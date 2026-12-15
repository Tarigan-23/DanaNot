import { 
  Borrower, BorrowerStatus, BorrowerRecoveryStatus, OverdueRecord,
  Loan, Payment, DashboardStats, CategoryFinancialStats,
  DatabaseBackup, BackupValidationResult, RestoreIntegrityReport,
  CloudSyncConfig, SavingsTransaction, AppSettings, BorrowerSavingsSummary 
} from '../types';
import { generateId, generateReceiptNo, calculateLoan, calculateSavingsDeposit } from '../utils';
import { getDB, isIndexedDBSupported } from './db';
import { evaluateBorrower, BorrowerEvaluation } from './overdue';
import { CURRENT_APP_VERSION } from '../version';

const STORAGE_KEYS = {
  borrowers: 'dananote_borrowers',
  loans: 'dananote_loans',
  payments: 'dananote_payments',
  savings: 'dananote_savings_transactions',
  overdueRecords: 'dananote_overdue_records',
  settings: 'dananote_app_settings',
  syncConfig: 'dananote_sync_config',
  initializedFlag: 'dananote_user_initialized',
  lastSeenChangelogVersion: 'dananote_last_seen_changelog_version',
};

const DEFAULT_SETTINGS: AppSettings = {
  defaultInterestRate: 20, // 20% default bunga
  defaultSavingsRate: 5,   // 5% default tabungan
  appName: 'DanaNote',
  updated_at: new Date().toISOString(),
};

// In-memory cache for instant zero-latency reads
let memoryCache = {
  borrowers: [] as Borrower[],
  loans: [] as Loan[],
  payments: [] as Payment[],
  savings: [] as SavingsTransaction[],
  overdueRecords: [] as OverdueRecord[],
  settings: { ...DEFAULT_SETTINGS } as AppSettings,
  initialized: false,
};

// Event listeners for data updates
type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribeDataChanges(callback: Listener): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

function notifyChange() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.error('Error in change listener:', e);
    }
  });
}

// LocalStorage Helpers with error handling
function getLocal<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch (e) {
    console.error(`Error reading ${key} from localStorage:`, e);
    return defaultValue;
  }
}

function setLocal<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn(`Error writing ${key} to localStorage:`, e);
  }
}

// Persist single entity to IndexedDB in background
async function persistToIndexedDB(
  storeName: 'borrowers' | 'loans' | 'payments' | 'savings_transactions',
  action: 'put' | 'delete' | 'clear',
  data?: any
) {
  if (!isIndexedDBSupported()) return;
  try {
    const db = await getDB();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);

    if (action === 'put' && data) {
      await store.put(data);
    } else if (action === 'delete' && data) {
      await store.delete(data);
    } else if (action === 'clear') {
      await store.clear();
    }
    await tx.done;
  } catch (err) {
    console.warn(`IndexedDB background error on ${storeName}:`, err);
  }
}

// Migration normalization for loans: preserve rate snapshot, status history, or calculate from fee
function normalizeLoan(l: any): Loan {
  const principal = Math.max(0, Math.round(Number(l.principal_amount || 0)));
  const fee = Math.max(0, Math.round(Number(l.interest_fee ?? l.total_interest ?? 0)));
  const totalDue = Math.max(0, Math.round(Number(l.total_due || principal + fee)));
  const status: 'lunas' | 'belum_lunas' = l.status === 'lunas' ? 'lunas' : 'belum_lunas';
  const loanDate = l.loan_date || l.created_at || new Date().toISOString();
  
  // Calculate or preserve interest rate snapshot
  let rate = l.interest_rate !== undefined ? Number(l.interest_rate) : undefined;
  if (rate === undefined || isNaN(rate)) {
    rate = principal > 0 ? Math.round(((fee / principal) * 100) * 100) / 100 : 20;
  }

  const statusHistory = Array.isArray(l.status_history) && l.status_history.length > 0
    ? l.status_history
    : [{ status, changed_at: loanDate, reason: 'Status awal pinjaman' }];

  return {
    ...l,
    principal_amount: principal,
    interest_rate: rate,
    interest_fee: fee,
    total_due: totalDue,
    status,
    status_history: statusHistory,
    savings_deposit_rate: l.savings_deposit_rate !== undefined ? Number(l.savings_deposit_rate) : undefined,
    savings_deposit_amount: l.savings_deposit_amount !== undefined ? Number(l.savings_deposit_amount) : undefined,
    loan_date: loanDate,
  };
}

function normalizeBorrower(b: any): Borrower {
  const now = new Date().toISOString();
  return {
    ...b,
    name: String(b.name || '').trim() || 'Tanpa Nama',
    status: b.status === 'overdue_3_months' || b.status === 'paid_off' ? b.status : 'active',
    recovery_status:
      b.recovery_status === 'overdue' || b.recovery_status === 'recovered' || b.recovery_status === 'paid_off'
        ? b.recovery_status
        : 'normal',
    created_at: b.created_at || now,
    updated_at: b.updated_at || now,
  };
}

// -------------------------------------------------------------
// APP SETTINGS
// -------------------------------------------------------------
export function getAppSettings(): AppSettings {
  if (!memoryCache.initialized) {
    memoryCache.settings = getLocal<AppSettings>(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS });
  }
  return { ...memoryCache.settings };
}

export function updateAppSettings(settings: Partial<AppSettings>): AppSettings {
  const updated: AppSettings = {
    ...memoryCache.settings,
    ...settings,
    updated_at: new Date().toISOString(),
  };

  memoryCache.settings = updated;
  setLocal(STORAGE_KEYS.settings, updated);

  if (isIndexedDBSupported()) {
    getDB().then((db) => {
      db.put('settings', { key: 'app_settings', value: updated }).catch((e) =>
        console.warn('Failed to save settings to IDB:', e)
      );
    });
  }

  notifyChange();
  return updated;
}

// -------------------------------------------------------------
// INITIALIZE STORAGE
// -------------------------------------------------------------
export async function initializeStorage(): Promise<void> {
  if (memoryCache.initialized) return;

  // 1. Initial read from localStorage
  const localBorrowers = getLocal<any[]>(STORAGE_KEYS.borrowers, []).map(normalizeBorrower);
  const localLoans = getLocal<any[]>(STORAGE_KEYS.loans, []).map(normalizeLoan);
  const localPayments = getLocal<Payment[]>(STORAGE_KEYS.payments, []);
  const localSavings = getLocal<SavingsTransaction[]>(STORAGE_KEYS.savings, []);
  const localOverdueRecords = getLocal<OverdueRecord[]>(STORAGE_KEYS.overdueRecords, []);
  const localSettings = getLocal<AppSettings>(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS });

  memoryCache.borrowers = localBorrowers;
  memoryCache.loans = localLoans;
  memoryCache.payments = localPayments;
  memoryCache.savings = localSavings;
  memoryCache.overdueRecords = localOverdueRecords;
  memoryCache.settings = localSettings;
  memoryCache.initialized = true;

  // 2. Hydrate & sync with IndexedDB safely
  if (isIndexedDBSupported()) {
    try {
      const db = await getDB();
      const idbBorrowers = (await db.getAll('borrowers')).map(normalizeBorrower);
      const idbLoansRaw = await db.getAll('loans');
      const idbLoans = idbLoansRaw.map(normalizeLoan);
      const idbPayments = await db.getAll('payments');
      const idbSavings = (await db.getAll('savings_transactions')) || [];
      const idbSettingsRecord = await db.get('settings', 'app_settings');
      const idbOverdueRecord = await db.get('settings', 'overdue_records');

      if (idbBorrowers.length === 0 && localBorrowers.length > 0) {
        // Migrate from localStorage to IndexedDB
        const txB = db.transaction('borrowers', 'readwrite');
        for (const b of localBorrowers) await txB.store.put(b);
        await txB.done;

        const txL = db.transaction('loans', 'readwrite');
        for (const l of localLoans) await txL.store.put(l);
        await txL.done;

        const txP = db.transaction('payments', 'readwrite');
        for (const p of localPayments) await txP.store.put(p);
        await txP.done;

        const txS = db.transaction('savings_transactions', 'readwrite');
        for (const s of localSavings) await txS.store.put(s);
        await txS.done;

        if (localOverdueRecords.length > 0) {
          await db.put('settings', { key: 'overdue_records', value: localOverdueRecords });
        }
      } else if (idbBorrowers.length > 0) {
        // Hydrate from IndexedDB if it holds the authority data
        memoryCache.borrowers = idbBorrowers;
        memoryCache.loans = idbLoans;
        memoryCache.payments = idbPayments;
        memoryCache.savings = idbSavings;

        setLocal(STORAGE_KEYS.borrowers, idbBorrowers);
        setLocal(STORAGE_KEYS.loans, idbLoans);
        setLocal(STORAGE_KEYS.payments, idbPayments);
        setLocal(STORAGE_KEYS.savings, idbSavings);
      }

      if (idbOverdueRecord && Array.isArray(idbOverdueRecord.value)) {
        memoryCache.overdueRecords = idbOverdueRecord.value;
        setLocal(STORAGE_KEYS.overdueRecords, memoryCache.overdueRecords);
      }

      if (idbSettingsRecord && idbSettingsRecord.value) {
        memoryCache.settings = { ...DEFAULT_SETTINGS, ...idbSettingsRecord.value };
        setLocal(STORAGE_KEYS.settings, memoryCache.settings);
      }
    } catch (e) {
      console.error('Failed to initialize IndexedDB:', e);
    }
  }

  // 3. Check initialized flag: ONLY seed demo data if this is the very first install
  // If the user has initialized or cleared data intentionally, DO NOT seed demo data again.
  const hasEverInitialized = localStorage.getItem(STORAGE_KEYS.initializedFlag);
  if (!hasEverInitialized && memoryCache.borrowers.length === 0) {
    seedDemoData();
    localStorage.setItem(STORAGE_KEYS.initializedFlag, 'true');
  } else if (!hasEverInitialized) {
    localStorage.setItem(STORAGE_KEYS.initializedFlag, 'true');
  }

  // 4. Evaluate and synchronize all borrower statuses (active / overdue_3_months / paid_off)
  reconcileBorrowerStatuses(new Date(), false);

  notifyChange();
}

// -------------------------------------------------------------
// BORROWER STATUS EVALUATION, OVERDUE RECORDS & SYNC ENGINE
// -------------------------------------------------------------
export function getOverdueRecords(): OverdueRecord[] {
  if (!memoryCache.initialized) {
    memoryCache.overdueRecords = getLocal<OverdueRecord[]>(STORAGE_KEYS.overdueRecords, []);
  }
  return [...memoryCache.overdueRecords];
}

function persistOverdueRecordsToIDB(records: OverdueRecord[]) {
  if (!isIndexedDBSupported()) return;
  getDB()
    .then((db) => db.put('settings', { key: 'overdue_records', value: records }))
    .catch((e) => console.warn('Failed to persist overdue_records to IDB:', e));
}

function reconcileBorrowerStatuses(now: Date = new Date(), shouldNotify: boolean = false): boolean {
  const borrowers = getBorrowers();
  const loans = getLoans();
  const payments = getPayments();
  const existingRecords = getOverdueRecords();
  const recordsMap = new Map<string, OverdueRecord>(
    existingRecords.map((r) => [r.borrower_id, r])
  );

  let hasBorrowerChanges = false;
  let hasRecordChanges = false;
  const nowIso = now.toISOString();

  const updatedBorrowers = borrowers.map((b) => {
    const ev = evaluateBorrower(b, loans, payments, now);
    const nextStatus = ev.status;
    const prevRecord = recordsMap.get(b.id);

    const nextOverdueSince =
      nextStatus === 'overdue_3_months'
        ? (b.overdue_since || prevRecord?.overdue_started_at || nowIso)
        : undefined;

    let nextRecoveryStatus: BorrowerRecoveryStatus = b.recovery_status || 'normal';
    let nextLastRecoveredAt = b.last_recovered_at;

    if (nextStatus === 'overdue_3_months') {
      nextRecoveryStatus = 'overdue';
      const dur = ev.elapsedSinceReference;
      const nextRecord: OverdueRecord = {
        id: b.id,
        borrower_id: b.id,
        borrower_name: b.name,
        last_payment_date: ev.lastPaymentDate,
        overdue_started_at: nextOverdueSince || nowIso,
        overdue_duration_days: dur?.totalDays || 0,
        overdue_duration_months: dur?.months || 0,
        overdue_duration_label: dur?.label || '3 bulan',
        total_principal: ev.unpaidPrincipal,
        remaining_principal: ev.remainingPrincipal,
        total_paid: ev.totalPaid,
        total_remaining: ev.totalRemaining,
        recovery_status: 'overdue',
        updated_at: nowIso,
      };
      if (
        !prevRecord ||
        prevRecord.recovery_status !== 'overdue' ||
        prevRecord.total_remaining !== nextRecord.total_remaining ||
        prevRecord.total_paid !== nextRecord.total_paid ||
        prevRecord.last_payment_date !== nextRecord.last_payment_date ||
        prevRecord.overdue_duration_days !== nextRecord.overdue_duration_days
      ) {
        recordsMap.set(b.id, nextRecord);
        hasRecordChanges = true;
      }
    } else if (b.status === 'overdue_3_months' || prevRecord?.recovery_status === 'overdue') {
      // Transitioned out of overdue_3_months -> recovered or paid_off
      nextRecoveryStatus = nextStatus === 'paid_off' ? 'paid_off' : 'recovered';
      nextLastRecoveredAt = nowIso;
      if (prevRecord) {
        recordsMap.set(b.id, {
          ...prevRecord,
          borrower_name: b.name,
          last_payment_date: ev.lastPaymentDate,
          total_paid: ev.totalPaid,
          total_remaining: ev.totalRemaining,
          remaining_principal: ev.remainingPrincipal,
          recovery_status: nextRecoveryStatus,
          recovered_at: prevRecord.recovered_at || nowIso,
          updated_at: nowIso,
        });
        hasRecordChanges = true;
      }
    } else if (nextStatus === 'paid_off') {
      nextRecoveryStatus = 'paid_off';
    } else if (nextRecoveryStatus !== 'recovered') {
      nextRecoveryStatus = 'normal';
    }

    if (
      b.status !== nextStatus ||
      b.overdue_since !== nextOverdueSince ||
      b.recovery_status !== nextRecoveryStatus ||
      b.last_recovered_at !== nextLastRecoveredAt
    ) {
      hasBorrowerChanges = true;
      const updated: Borrower = {
        ...b,
        status: nextStatus,
        overdue_since: nextOverdueSince,
        recovery_status: nextRecoveryStatus,
        last_recovered_at: nextLastRecoveredAt,
        updated_at: nowIso,
        sync_status: 'pending',
      };
      persistToIndexedDB('borrowers', 'put', updated);
      return updated;
    }
    return b;
  });

  if (hasRecordChanges) {
    memoryCache.overdueRecords = Array.from(recordsMap.values());
    setLocal(STORAGE_KEYS.overdueRecords, memoryCache.overdueRecords);
    persistOverdueRecordsToIDB(memoryCache.overdueRecords);
  }

  if (hasBorrowerChanges) {
    memoryCache.borrowers = updatedBorrowers;
    setLocal(STORAGE_KEYS.borrowers, memoryCache.borrowers);
  }

  if ((hasBorrowerChanges || hasRecordChanges) && shouldNotify) {
    notifyChange();
  }

  return hasBorrowerChanges || hasRecordChanges;
}

export function syncBorrowerStatuses(now: Date = new Date()): boolean {
  return reconcileBorrowerStatuses(now, true);
}

export function getBorrowerEvaluations(now: Date = new Date()): BorrowerEvaluation[] {
  const borrowers = getBorrowers();
  const loans = getLoans();
  const payments = getPayments();
  return borrowers.map((b) => evaluateBorrower(b, loans, payments, now));
}

export function getOverdueBorrowers(now: Date = new Date()): BorrowerEvaluation[] {
  return getBorrowerEvaluations(now).filter((ev) => ev.status === 'overdue_3_months');
}

export function restoreBorrowerToActive(
  borrowerId: string,
  now: Date = new Date()
): { success: boolean; status: BorrowerStatus; message: string } {
  const borrower = getBorrower(borrowerId);
  if (!borrower) {
    return {
      success: false,
      status: 'active',
      message: 'Data peminjam tidak ditemukan.',
    };
  }

  const ev = evaluateBorrower(borrower, getLoans(), getPayments(), now);
  if (ev.status === 'paid_off') {
    reconcileBorrowerStatuses(now, true);
    return {
      success: true,
      status: 'paid_off',
      message: 'Seluruh pinjaman peminjam ini telah lunas. Status diperbarui ke Lunas.',
    };
  }

  if (ev.isOverdue3Months) {
    return {
      success: false,
      status: 'overdue_3_months',
      message: `Peminjam belum melakukan pembayaran selama ${ev.elapsedSinceReference?.label || '3 bulan'}. Catat pembayaran baru untuk mengembalikan peminjam ke kategori Aktif.`,
    };
  }

  reconcileBorrowerStatuses(now, true);
  return {
    success: true,
    status: 'active',
    message: 'Peminjam berhasil dikembalikan ke kategori Peminjam Aktif.',
  };
}

// -------------------------------------------------------------
// BORROWERS CRUD
// -------------------------------------------------------------
export function getBorrowers(): Borrower[] {
  if (!memoryCache.initialized) {
    memoryCache.borrowers = getLocal<Borrower[]>(STORAGE_KEYS.borrowers, []);
  }
  return [...memoryCache.borrowers];
}

export function getBorrower(id: string): Borrower | undefined {
  return getBorrowers().find((b) => b.id === id);
}

export function addBorrower(data: Omit<Borrower, 'id' | 'created_at' | 'updated_at'>): Borrower {
  const now = new Date().toISOString();
  const borrower: Borrower = {
    ...data,
    id: generateId(),
    status: data.status || 'active',
    created_at: now,
    updated_at: now,
    sync_status: 'pending',
  };

  memoryCache.borrowers.push(borrower);
  setLocal(STORAGE_KEYS.borrowers, memoryCache.borrowers);
  persistToIndexedDB('borrowers', 'put', borrower);
  notifyChange();
  return borrower;
}

export function updateBorrower(
  id: string,
  data: Partial<Omit<Borrower, 'id' | 'created_at'>>
): Borrower | null {
  const idx = memoryCache.borrowers.findIndex((b) => b.id === id);
  if (idx === -1) return null;

  const updated: Borrower = {
    ...memoryCache.borrowers[idx],
    ...data,
    updated_at: new Date().toISOString(),
    sync_status: 'pending',
  };

  memoryCache.borrowers[idx] = updated;
  setLocal(STORAGE_KEYS.borrowers, memoryCache.borrowers);
  persistToIndexedDB('borrowers', 'put', updated);
  notifyChange();
  return updated;
}

export function deleteBorrower(id: string): boolean {
  memoryCache.borrowers = memoryCache.borrowers.filter((b) => b.id !== id);
  setLocal(STORAGE_KEYS.borrowers, memoryCache.borrowers);
  persistToIndexedDB('borrowers', 'delete', id);

  // Cascade delete related loans
  const loansToDelete = memoryCache.loans.filter((l) => l.borrower_id === id);
  const loanIdsToDelete = new Set(loansToDelete.map((l) => l.id));

  memoryCache.loans = memoryCache.loans.filter((l) => l.borrower_id !== id);
  setLocal(STORAGE_KEYS.loans, memoryCache.loans);
  loansToDelete.forEach((l) => persistToIndexedDB('loans', 'delete', l.id));

  // Cascade delete related payments
  const paymentsToDelete = memoryCache.payments.filter((p) => loanIdsToDelete.has(p.loan_id) || p.borrower_id === id);
  memoryCache.payments = memoryCache.payments.filter((p) => !loanIdsToDelete.has(p.loan_id) && p.borrower_id !== id);
  setLocal(STORAGE_KEYS.payments, memoryCache.payments);
  paymentsToDelete.forEach((p) => persistToIndexedDB('payments', 'delete', p.id));

  // Cascade delete savings transactions
  const savingsToDelete = memoryCache.savings.filter((s) => s.borrower_id === id);
  memoryCache.savings = memoryCache.savings.filter((s) => s.borrower_id !== id);
  setLocal(STORAGE_KEYS.savings, memoryCache.savings);
  savingsToDelete.forEach((s) => persistToIndexedDB('savings_transactions', 'delete', s.id));

  notifyChange();
  return true;
}

// -------------------------------------------------------------
// LOANS CRUD WITH DYNAMIC INTEREST & AUTO SAVINGS
// -------------------------------------------------------------
export function getLoans(): Loan[] {
  if (!memoryCache.initialized) {
    memoryCache.loans = getLocal<any[]>(STORAGE_KEYS.loans, []).map(normalizeLoan);
  }
  return [...memoryCache.loans];
}

export function getLoan(id: string): Loan | undefined {
  return getLoans().find((l) => l.id === id);
}

export function getLoansByBorrower(borrowerId: string): Loan[] {
  return getLoans().filter((l) => l.borrower_id === borrowerId);
}

export function addLoan(
  data: Omit<Loan, 'id' | 'created_at' | 'updated_at' | 'status'> & { 
    status?: 'lunas' | 'belum_lunas';
    skipSavingsDeposit?: boolean;
  }
): Loan {
  const now = new Date().toISOString();
  const settings = getAppSettings();
  
  const principal = Math.max(0, Math.round(Number(data.principal_amount) || 0));
  
  // Dynamic interest rate snapshot
  const interestRate = data.interest_rate !== undefined 
    ? Number(data.interest_rate) 
    : settings.defaultInterestRate;

  // Calculate interest fee from rate or provided fee
  const interestFee = data.interest_fee !== undefined
    ? Math.max(0, Math.round(Number(data.interest_fee)))
    : Math.round((principal * interestRate) / 100);

  const totalDue = data.total_due !== undefined && data.total_due > 0
    ? Math.round(Number(data.total_due))
    : principal + interestFee;

  // Automatic savings addition (default 5% from principal)
  const savingsRate = data.savings_deposit_rate !== undefined
    ? Number(data.savings_deposit_rate)
    : settings.defaultSavingsRate;

  const savingsAmount = data.savings_deposit_amount !== undefined
    ? Number(data.savings_deposit_amount)
    : calculateSavingsDeposit(principal, savingsRate);

  const loanId = generateId();
  const loanDate = data.loan_date || now;
  const initialStatus: 'lunas' | 'belum_lunas' = data.status || 'belum_lunas';

  const loan: Loan = {
    ...data,
    id: loanId,
    principal_amount: principal,
    interest_rate: interestRate,
    interest_fee: interestFee,
    total_due: totalDue,
    status: initialStatus,
    status_history: data.status_history || [
      { status: initialStatus, changed_at: loanDate, reason: 'Pinjaman dibuat' },
    ],
    savings_deposit_rate: savingsRate,
    savings_deposit_amount: savingsAmount,
    loan_date: loanDate,
    created_at: now,
    updated_at: now,
    sync_status: 'pending',
  };

  memoryCache.loans.push(loan);
  setLocal(STORAGE_KEYS.loans, memoryCache.loans);
  persistToIndexedDB('loans', 'put', loan);

  // Automatically record savings transaction if savingsAmount > 0 and not skipped
  if (!data.skipSavingsDeposit && savingsAmount > 0) {
    addSavingsTransaction({
      borrower_id: data.borrower_id,
      loan_id: loanId,
      type: 'deposit_loan',
      amount: savingsAmount,
      date: loan.loan_date,
      notes: `Tabungan otomatis pinjaman baru (${savingsRate}% dari pokok ${principal.toLocaleString('id-ID')})`,
    });
  }

  reconcileBorrowerStatuses(new Date(), false);
  notifyChange();
  return loan;
}

export function updateLoan(
  id: string,
  data: Partial<Omit<Loan, 'id' | 'created_at'>>
): Loan | null {
  const idx = memoryCache.loans.findIndex((l) => l.id === id);
  if (idx === -1) return null;

  const updated: Loan = {
    ...memoryCache.loans[idx],
    ...data,
    updated_at: new Date().toISOString(),
    sync_status: 'pending',
  };

  memoryCache.loans[idx] = updated;
  setLocal(STORAGE_KEYS.loans, memoryCache.loans);
  persistToIndexedDB('loans', 'put', updated);
  notifyChange();
  return updated;
}

export function deleteLoan(id: string): boolean {
  const targetLoan = getLoan(id);
  if (!targetLoan) return false;

  memoryCache.loans = memoryCache.loans.filter((l) => l.id !== id);
  setLocal(STORAGE_KEYS.loans, memoryCache.loans);
  persistToIndexedDB('loans', 'delete', id);

  // Cascade delete payments
  const paymentsToDelete = memoryCache.payments.filter((p) => p.loan_id === id);
  memoryCache.payments = memoryCache.payments.filter((p) => p.loan_id !== id);
  setLocal(STORAGE_KEYS.payments, memoryCache.payments);
  paymentsToDelete.forEach((p) => persistToIndexedDB('payments', 'delete', p.id));

  // Cascade delete savings transactions tied to this loan
  const savingsToDelete = memoryCache.savings.filter((s) => s.loan_id === id);
  memoryCache.savings = memoryCache.savings.filter((s) => s.loan_id !== id);
  setLocal(STORAGE_KEYS.savings, memoryCache.savings);
  savingsToDelete.forEach((s) => persistToIndexedDB('savings_transactions', 'delete', s.id));

  reconcileBorrowerStatuses(new Date(), false);
  notifyChange();
  return true;
}

// -------------------------------------------------------------
// PAYMENTS CRUD (CASH & SAVINGS)
// -------------------------------------------------------------
export function getPayments(): Payment[] {
  if (!memoryCache.initialized) {
    memoryCache.payments = getLocal<Payment[]>(STORAGE_KEYS.payments, []);
  }
  return [...memoryCache.payments];
}

export function getPayment(id: string): Payment | undefined {
  return getPayments().find((p) => p.id === id);
}

export function getPaymentsByLoan(loanId: string): Payment[] {
  return getPayments()
    .filter((p) => p.loan_id === loanId)
    .sort((a, b) => new Date(a.payment_date).getTime() - new Date(b.payment_date).getTime());
}

export function getTotalPaidForLoan(loanId: string): number {
  return getPaymentsByLoan(loanId).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}

export function addPayment(
  data: Omit<Payment, 'id' | 'created_at' | 'receipt_no'> & { receipt_no?: string }
): Payment {
  const now = new Date().toISOString();
  const paymentId = generateId();
  const isSavings = data.is_savings_payment || data.payment_method === 'Tabungan';

  const loan = getLoan(data.loan_id);
  const borrowerId = data.borrower_id || loan?.borrower_id;

  if (isSavings && borrowerId) {
    const summary = getBorrowerSavings(borrowerId);
    if (data.amount > summary.currentBalance) {
      throw new Error(`Saldo tabungan tidak mencukupi. Saldo tersedia: Rp${summary.currentBalance.toLocaleString('id-ID')}`);
    }
  }

  const payment: Payment = {
    ...data,
    id: paymentId,
    borrower_id: borrowerId,
    receipt_no: data.receipt_no || generateReceiptNo(),
    payment_date: data.payment_date || now,
    is_savings_payment: isSavings,
    payment_method: isSavings ? 'Tabungan' : data.payment_method || 'Tunai',
    created_at: now,
    sync_status: 'pending',
  };

  memoryCache.payments.push(payment);
  setLocal(STORAGE_KEYS.payments, memoryCache.payments);
  persistToIndexedDB('payments', 'put', payment);

  // If paid via savings, record savings usage deduction
  if (isSavings && borrowerId) {
    addSavingsTransaction({
      borrower_id: borrowerId,
      loan_id: data.loan_id,
      payment_id: paymentId,
      type: 'payment_usage',
      amount: data.amount,
      date: payment.payment_date,
      notes: `Pembayaran pinjaman menggunakan tabungan (Kuitansi: ${payment.receipt_no})`,
    });
  }

  // Recalculate loan status & borrower status (including automatic recovery from overdue)
  recalculateLoanStatus(data.loan_id);
  reconcileBorrowerStatuses(new Date(), false);
  notifyChange();
  return payment;
}

export function deletePayment(id: string): boolean {
  const payment = getPayment(id);
  if (!payment) return false;

  const loanId = payment.loan_id;
  memoryCache.payments = memoryCache.payments.filter((p) => p.id !== id);
  setLocal(STORAGE_KEYS.payments, memoryCache.payments);
  persistToIndexedDB('payments', 'delete', id);

  // If this was a savings payment, delete associated savings deduction
  if (payment.is_savings_payment) {
    const relatedSavings = memoryCache.savings.filter((s) => s.payment_id === id);
    memoryCache.savings = memoryCache.savings.filter((s) => s.payment_id !== id);
    setLocal(STORAGE_KEYS.savings, memoryCache.savings);
    relatedSavings.forEach((s) => persistToIndexedDB('savings_transactions', 'delete', s.id));
  }

  recalculateLoanStatus(loanId);
  reconcileBorrowerStatuses(new Date(), false);
  notifyChange();
  return true;
}

function recalculateLoanStatus(loanId: string) {
  const loan = getLoan(loanId);
  if (!loan) return;

  const totalPaid = getTotalPaidForLoan(loanId);
  const isPaid = totalPaid >= loan.total_due;
  const newStatus: 'lunas' | 'belum_lunas' = isPaid ? 'lunas' : 'belum_lunas';

  if (loan.status !== newStatus) {
    const existingHistory = Array.isArray(loan.status_history) ? loan.status_history : [];
    const nextHistory = [
      ...existingHistory,
      {
        status: newStatus,
        changed_at: new Date().toISOString(),
        reason: newStatus === 'lunas' ? 'Seluruh tagihan telah dibayar lunas' : 'Status berubah menjadi belum lunas',
      },
    ];
    updateLoan(loanId, { status: newStatus, status_history: nextHistory });
  }
}

// -------------------------------------------------------------
// SAVINGS TRANSACTIONS CRUD
// -------------------------------------------------------------
export function getSavingsTransactions(): SavingsTransaction[] {
  if (!memoryCache.initialized) {
    memoryCache.savings = getLocal<SavingsTransaction[]>(STORAGE_KEYS.savings, []);
  }
  return [...memoryCache.savings];
}

export function getSavingsByBorrower(borrowerId: string): SavingsTransaction[] {
  return getSavingsTransactions()
    .filter((s) => s.borrower_id === borrowerId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function getBorrowerSavings(borrowerId: string): BorrowerSavingsSummary {
  const txs = getSavingsByBorrower(borrowerId);
  let totalDeposited = 0;
  let totalUsed = 0;
  let totalWithdrawn = 0;

  for (const t of txs) {
    const amt = Number(t.amount) || 0;
    if (t.type === 'deposit_loan' || (t.type === 'adjustment' && amt > 0)) {
      totalDeposited += amt;
    } else if (t.type === 'payment_usage') {
      totalUsed += amt;
    } else if (t.type === 'withdrawal' || (t.type === 'adjustment' && amt < 0)) {
      totalWithdrawn += Math.abs(amt);
    }
  }

  const currentBalance = Math.max(0, totalDeposited - totalUsed - totalWithdrawn);
  return {
    totalDeposited,
    totalUsed,
    totalWithdrawn,
    currentBalance,
  };
}

export function addSavingsTransaction(
  data: Omit<SavingsTransaction, 'id' | 'created_at'>
): SavingsTransaction {
  // Prevent duplicate automated deposit if loan_id already deposited
  if (data.type === 'deposit_loan' && data.loan_id) {
    const existing = memoryCache.savings.find(
      (s) => s.loan_id === data.loan_id && s.type === 'deposit_loan'
    );
    if (existing) {
      return existing;
    }
  }

  const now = new Date().toISOString();
  const tx: SavingsTransaction = {
    ...data,
    id: generateId(),
    amount: Math.round(Number(data.amount) || 0),
    date: data.date || now,
    created_at: now,
    sync_status: 'pending',
  };

  memoryCache.savings.push(tx);
  setLocal(STORAGE_KEYS.savings, memoryCache.savings);
  persistToIndexedDB('savings_transactions', 'put', tx);
  notifyChange();
  return tx;
}

export function withdrawSavings(
  borrowerId: string,
  amount: number,
  notes?: string
): SavingsTransaction {
  const validAmount = Math.max(0, Math.round(Number(amount) || 0));
  const summary = getBorrowerSavings(borrowerId);

  if (validAmount <= 0) {
    throw new Error('Nominal penarikan tabungan harus lebih dari 0.');
  }

  if (validAmount > summary.currentBalance) {
    throw new Error(`Nominal penarikan (Rp${validAmount.toLocaleString('id-ID')}) melebihi saldo tersedia (Rp${summary.currentBalance.toLocaleString('id-ID')}).`);
  }

  return addSavingsTransaction({
    borrower_id: borrowerId,
    type: 'withdrawal',
    amount: validAmount,
    date: new Date().toISOString(),
    notes: notes || 'Penarikan tabungan peminjam',
  });
}

// -------------------------------------------------------------
// DASHBOARD & STATS
// -------------------------------------------------------------
function createEmptyCategoryStats(): CategoryFinancialStats {
  return {
    borrowersCount: 0,
    loansCount: 0,
    unpaidLoansCount: 0,
    paidLoansCount: 0,
    totalPrincipal: 0,
    unpaidPrincipal: 0,
    remainingPrincipal: 0,
    totalInterestFee: 0,
    totalDue: 0,
    totalPaid: 0,
    totalPaidCash: 0,
    totalPaidSavings: 0,
    totalRemaining: 0,
    totalSavingsBalance: 0,
  };
}

function accumulateCategoryStats(
  target: CategoryFinancialStats,
  ev: BorrowerEvaluation,
  savingsBalance: number
) {
  target.borrowersCount += 1;
  target.loansCount += ev.loans.length;
  target.unpaidLoansCount += ev.unpaidLoans.length;
  target.paidLoansCount += ev.paidLoans.length;
  target.totalPrincipal += ev.totalPrincipal;
  target.unpaidPrincipal += ev.unpaidPrincipal;
  target.remainingPrincipal += ev.remainingPrincipal;
  target.totalInterestFee += ev.totalInterestFee;
  target.totalDue += ev.totalDue;
  target.totalPaid += ev.totalPaid;
  target.totalPaidCash += ev.totalPaidCash;
  target.totalPaidSavings += ev.totalPaidSavings;
  target.totalRemaining += ev.totalRemaining;
  target.totalSavingsBalance += savingsBalance;
}

export function getDashboardStats(now: Date = new Date()): DashboardStats {
  const loans = getLoans();
  const payments = getPayments();
  const borrowers = getBorrowers();

  const active = createEmptyCategoryStats();
  const overdue = createEmptyCategoryStats();
  const paidOff = createEmptyCategoryStats();
  const combined = createEmptyCategoryStats();

  for (const b of borrowers) {
    const ev = evaluateBorrower(b, loans, payments, now);
    const savingsBalance = getBorrowerSavings(b.id).currentBalance;

    accumulateCategoryStats(combined, ev, savingsBalance);

    if (ev.status === 'overdue_3_months') {
      accumulateCategoryStats(overdue, ev, savingsBalance);
    } else if (ev.status === 'paid_off') {
      accumulateCategoryStats(paidOff, ev, savingsBalance);
    } else {
      accumulateCategoryStats(active, ev, savingsBalance);
    }
  }

  const recoveryRate =
    combined.totalDue > 0
      ? Math.min(100, Math.round((combined.totalPaid / combined.totalDue) * 100))
      : 0;

  return {
    totalPrincipal: active.totalPrincipal,
    totalInterestFee: active.totalInterestFee,
    totalDue: active.totalDue,
    totalPaid: combined.totalPaid,
    totalPaidCash: combined.totalPaidCash,
    totalPaidSavings: combined.totalPaidSavings,
    totalSavingsBalance: combined.totalSavingsBalance,
    totalRemaining: active.totalRemaining,
    totalBorrowers: combined.borrowersCount,
    activeBorrowersCount: active.borrowersCount,
    overdueBorrowersCount: overdue.borrowersCount,
    paidOffBorrowersCount: paidOff.borrowersCount,
    unpaidLoans: combined.unpaidLoansCount,
    paidLoans: combined.paidLoansCount,
    recoveryRate,
    active,
    overdue,
    paidOff,
    combined,
  };
}

export function getRecentPayments(limit: number = 5): (Payment & { loan?: Loan; borrower_name?: string })[] {
  const payments = [...getPayments()]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);

  return payments.map((p) => {
    const loan = getLoan(p.loan_id);
    const borrower = loan ? getBorrower(loan.borrower_id) : undefined;
    return { ...p, loan, borrower_name: borrower?.name };
  });
}

export function getRecentLoans(limit: number = 5): (Loan & { borrower_name?: string })[] {
  const loans = [...getLoans()]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit);

  return loans.map((l) => {
    const borrower = getBorrower(l.borrower_id);
    return { ...l, borrower_name: borrower?.name };
  });
}

// -------------------------------------------------------------
// BACKUP, PRE-RESTORE VALIDATION, INTEGRITY CHECK & RESTORE
// -------------------------------------------------------------
function computeBackupChecksum(payload: {
  borrowers: Borrower[];
  loans: Loan[];
  payments: Payment[];
  savings_transactions: SavingsTransaction[];
  overdue_records: OverdueRecord[];
}): string {
  const totalPrincipal = payload.loans.reduce((s, l) => s + (Number(l.principal_amount) || 0), 0);
  const totalPaid = payload.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const totalSavingsAmt = payload.savings_transactions.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const raw = [
    payload.borrowers.length,
    payload.loans.length,
    payload.payments.length,
    payload.savings_transactions.length,
    payload.overdue_records.length,
    totalPrincipal,
    totalPaid,
    totalSavingsAmt,
  ].join(':');
  // Deterministic lightweight hash
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `DN4-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function createBackup(now: Date = new Date()): DatabaseBackup {
  // Ensure borrower statuses & overdue records are freshly reconciled before exporting
  reconcileBorrowerStatuses(now, false);

  const borrowers = getBorrowers().map(normalizeBorrower);
  const loans = getLoans().map(normalizeLoan);
  const payments = getPayments();
  const savingsTransactions = getSavingsTransactions();
  const overdueRecords = getOverdueRecords();
  const settings = getAppSettings();
  const stats = getDashboardStats(now);
  const syncCfg = getSyncConfig();

  const checksum = computeBackupChecksum({
    borrowers,
    loans,
    payments,
    savings_transactions: savingsTransactions,
    overdue_records: overdueRecords,
  });

  return {
    app: 'DanaNote',
    version: 4,
    app_version: CURRENT_APP_VERSION,
    exported_at: now.toISOString(),
    data: {
      borrowers,
      loans,
      payments,
      savings_transactions: savingsTransactions,
      overdue_records: overdueRecords,
      settings,
      preferences: {
        last_seen_changelog_version: getLastSeenChangelogVersion(),
        cloud_sync_enabled: syncCfg.enabled,
      },
    },
    summary: {
      borrowers_total: borrowers.length,
      active_borrowers: stats.activeBorrowersCount,
      overdue_borrowers: stats.overdueBorrowersCount,
      paid_off_borrowers: stats.paidOffBorrowersCount,
      loans_total: loans.length,
      payments_total: payments.length,
      savings_transactions_total: savingsTransactions.length,
      total_principal: stats.combined.totalPrincipal,
      total_paid: stats.combined.totalPaid,
      total_remaining: stats.combined.totalRemaining,
      total_savings_balance: stats.combined.totalSavingsBalance,
    },
    checksum,
  };
}

export function inspectBackupFile(
  backupData: any,
  fileName: string = 'cadangan.json',
  now: Date = new Date()
): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!backupData || typeof backupData !== 'object') {
    return {
      isValid: false,
      fileName,
      appName: 'Tidak Diketahui',
      schemaVersion: 0,
      appVersion: '-',
      exportedAt: '-',
      needsMigration: false,
      errors: ['File bukan format objek JSON DanaNote yang valid.'],
      warnings: [],
      counts: {
        borrowers: 0,
        activeBorrowers: 0,
        overdueBorrowers: 0,
        paidOffBorrowers: 0,
        loans: 0,
        payments: 0,
        savings: 0,
        overdueRecords: 0,
      },
    };
  }

  if (backupData.app && backupData.app !== 'DanaNote') {
    errors.push(`Aplikasi sumber tidak cocok ("${backupData.app}"). Hanya file cadangan DanaNote yang didukung.`);
  }

  if (!backupData.data || !Array.isArray(backupData.data.borrowers)) {
    errors.push('Struktur cadangan tidak valid: daftar data peminjam tidak ditemukan.');
  }

  if (backupData.data?.loans !== undefined && !Array.isArray(backupData.data.loans)) {
    errors.push('Struktur cadangan tidak valid: daftar pinjaman rusak.');
  }

  if (backupData.data?.payments !== undefined && !Array.isArray(backupData.data.payments)) {
    errors.push('Struktur cadangan tidak valid: daftar pembayaran rusak.');
  }

  const schemaVersion = Number(backupData.version) || 1;
  const appVersion = backupData.app_version
    ? String(backupData.app_version)
    : schemaVersion <= 3
    ? '1.2.0 (atau lebih lama)'
    : CURRENT_APP_VERSION;
  const needsMigration = schemaVersion < 4 || !backupData.app_version;

  if (needsMigration && errors.length === 0) {
    warnings.push(
      `Backup berasal dari format versi sebelumnya (skema v${schemaVersion}). Sistem akan melakukan migrasi otomatis ke format v1.3.0 tanpa menghilangkan data lama.`
    );
  }

  const rawBorrowers: any[] = Array.isArray(backupData.data?.borrowers) ? backupData.data.borrowers : [];
  const rawLoans: any[] = Array.isArray(backupData.data?.loans) ? backupData.data.loans : [];
  const rawPayments: any[] = Array.isArray(backupData.data?.payments) ? backupData.data.payments : [];
  const rawSavings: any[] = Array.isArray(backupData.data?.savings_transactions) ? backupData.data.savings_transactions : [];
  const rawOverdueRecords: any[] = Array.isArray(backupData.data?.overdue_records) ? backupData.data.overdue_records : [];

  // Deduplicate check
  const bUnique = new Map<string, Borrower>();
  rawBorrowers.forEach((b) => {
    if (b && b.id) bUnique.set(b.id, normalizeBorrower(b));
  });
  const lUnique = new Map<string, Loan>();
  rawLoans.forEach((l) => {
    if (l && l.id) lUnique.set(l.id, normalizeLoan(l));
  });
  const pUnique = new Map<string, Payment>();
  rawPayments.forEach((p) => {
    if (p && p.id) pUnique.set(p.id, p);
  });
  const sUnique = new Map<string, SavingsTransaction>();
  rawSavings.forEach((s) => {
    if (s && s.id) sUnique.set(s.id, s);
  });

  if (
    bUnique.size < rawBorrowers.length ||
    lUnique.size < rawLoans.length ||
    pUnique.size < rawPayments.length ||
    sUnique.size < rawSavings.length
  ) {
    warnings.push('Terdeteksi beberapa ID duplikat dalam file backup; sistem akan menyaring otomatis agar tidak terjadi penggandaan transaksi.');
  }

  const borrowersArr = Array.from(bUnique.values());
  const loansArr = Array.from(lUnique.values());
  const paymentsArr = Array.from(pUnique.values());

  // Evaluate categories from the backup dataset
  let activeBorrowers = 0;
  let overdueBorrowers = 0;
  let paidOffBorrowers = 0;
  for (const b of borrowersArr) {
    const ev = evaluateBorrower(b, loansArr, paymentsArr, now);
    if (ev.status === 'overdue_3_months') overdueBorrowers += 1;
    else if (ev.status === 'paid_off') paidOffBorrowers += 1;
    else activeBorrowers += 1;
  }

  // Verify checksum if present in v4+ backups
  if (backupData.checksum && schemaVersion >= 4) {
    const expected = computeBackupChecksum({
      borrowers: rawBorrowers,
      loans: rawLoans,
      payments: rawPayments,
      savings_transactions: rawSavings,
      overdue_records: rawOverdueRecords,
    });
    if (expected !== backupData.checksum) {
      warnings.push('Checksum file backup berbeda dari metadata; pastikan file tidak pernah dimodifikasi secara manual.');
    }
  }

  return {
    isValid: errors.length === 0,
    fileName,
    appName: backupData.app || 'DanaNote',
    schemaVersion,
    appVersion,
    exportedAt: backupData.exported_at || '-',
    needsMigration,
    errors,
    warnings,
    counts: {
      borrowers: borrowersArr.length,
      activeBorrowers,
      overdueBorrowers,
      paidOffBorrowers,
      loans: loansArr.length,
      payments: paymentsArr.length,
      savings: sUnique.size,
      overdueRecords: rawOverdueRecords.length > 0
        ? rawOverdueRecords.filter((r) => r?.recovery_status === 'overdue').length || overdueBorrowers
        : overdueBorrowers,
    },
  };
}

export function validateDatabaseIntegrity(now: Date = new Date()): RestoreIntegrityReport {
  const borrowers = getBorrowers();
  const loans = getLoans();
  const payments = getPayments();
  const savings = getSavingsTransactions();

  const borrowerIds = new Set(borrowers.map((b) => b.id));
  const loanIds = new Set(loans.map((l) => l.id));

  const warnings: string[] = [];
  let orphanLoans = 0;
  let orphanPayments = 0;

  for (const l of loans) {
    if (!borrowerIds.has(l.borrower_id)) {
      orphanLoans += 1;
    }
  }
  for (const p of payments) {
    if (!loanIds.has(p.loan_id)) {
      orphanPayments += 1;
    }
  }
  for (const s of savings) {
    if (!borrowerIds.has(s.borrower_id)) {
      warnings.push(`Mutasi tabungan ${s.id} merujuk peminjam yang tidak ditemukan.`);
    }
  }

  if (orphanLoans > 0) {
    warnings.push(`Terdapat ${orphanLoans} pinjaman tanpa referensi peminjam.`);
  }
  if (orphanPayments > 0) {
    warnings.push(`Terdapat ${orphanPayments} pembayaran tanpa referensi pinjaman.`);
  }

  let active = 0;
  let overdue = 0;
  let paidOff = 0;
  for (const b of borrowers) {
    const ev = evaluateBorrower(b, loans, payments, now);
    if (ev.status === 'overdue_3_months') overdue += 1;
    else if (ev.status === 'paid_off') paidOff += 1;
    else active += 1;
  }

  return {
    isConsistent: orphanLoans === 0 && orphanPayments === 0 && warnings.length === 0,
    orphanLoansRemovedOrFlagged: orphanLoans,
    orphanPaymentsCount: orphanPayments,
    duplicateIdsResolved: 0,
    migratedFromLegacy: false,
    borrowersByStatus: {
      active,
      overdue_3_months: overdue,
      paid_off: paidOff,
    },
    warnings,
  };
}

export async function restoreBackup(
  backupData: any,
  mode: 'replace' | 'merge' = 'replace',
  now: Date = new Date()
): Promise<{
  success: boolean;
  message: string;
  counts: { borrowers: number; loans: number; payments: number; savings: number; overdue: number };
  integrity?: RestoreIntegrityReport;
}> {
  // 1. Validate BEFORE touching any existing data
  const inspection = inspectBackupFile(backupData, 'backup.json', now);
  if (!inspection.isValid) {
    return {
      success: false,
      message: inspection.errors.join(' '),
      counts: { borrowers: 0, loans: 0, payments: 0, savings: 0, overdue: 0 },
    };
  }

  // 2. Snapshot current state for atomic rollback if any write fails
  const snapshot = {
    borrowers: [...getBorrowers()],
    loans: [...getLoans()],
    payments: [...getPayments()],
    savings: [...getSavingsTransactions()],
    overdueRecords: [...getOverdueRecords()],
    settings: { ...getAppSettings() },
  };

  try {
    // Deduplicate incoming arrays by ID so no duplicate records ever enter storage
    const dedup = <T extends { id?: string }>(arr: T[]): T[] => {
      const m = new Map<string, T>();
      for (const item of arr) {
        if (item && item.id) m.set(item.id, item);
      }
      return Array.from(m.values());
    };

    const incomingBorrowers: Borrower[] = dedup((backupData.data.borrowers || []).map(normalizeBorrower));
    const incomingLoans: Loan[] = dedup((backupData.data.loans || []).map(normalizeLoan));
    const incomingPayments: Payment[] = dedup(backupData.data.payments || []);
    const incomingSavings: SavingsTransaction[] = dedup(backupData.data.savings_transactions || []);
    const incomingOverdueRecords: OverdueRecord[] = dedup(backupData.data.overdue_records || []);
    const incomingSettings: AppSettings = backupData.data.settings || DEFAULT_SETTINGS;

    let duplicatesResolved =
      (backupData.data.borrowers?.length || 0) - incomingBorrowers.length +
      (backupData.data.loans?.length || 0) - incomingLoans.length +
      (backupData.data.payments?.length || 0) - incomingPayments.length +
      (backupData.data.savings_transactions?.length || 0) - incomingSavings.length;

    if (mode === 'replace') {
      memoryCache.borrowers = incomingBorrowers;
      memoryCache.loans = incomingLoans;
      memoryCache.payments = incomingPayments;
      memoryCache.savings = incomingSavings;
      memoryCache.overdueRecords = incomingOverdueRecords;
      memoryCache.settings = { ...DEFAULT_SETTINGS, ...incomingSettings };
    } else {
      const bMap = new Map(memoryCache.borrowers.map((b) => [b.id, b]));
      incomingBorrowers.forEach((b) => bMap.set(b.id, b));
      memoryCache.borrowers = Array.from(bMap.values());

      const lMap = new Map(memoryCache.loans.map((l) => [l.id, l]));
      incomingLoans.forEach((l) => lMap.set(l.id, l));
      memoryCache.loans = Array.from(lMap.values());

      const pMap = new Map(memoryCache.payments.map((p) => [p.id, p]));
      incomingPayments.forEach((p) => pMap.set(p.id, p));
      memoryCache.payments = Array.from(pMap.values());

      const sMap = new Map(memoryCache.savings.map((s) => [s.id, s]));
      incomingSavings.forEach((s) => sMap.set(s.id, s));
      memoryCache.savings = Array.from(sMap.values());

      const oMap = new Map(memoryCache.overdueRecords.map((o) => [o.borrower_id, o]));
      incomingOverdueRecords.forEach((o) => oMap.set(o.borrower_id, o));
      memoryCache.overdueRecords = Array.from(oMap.values());
    }

    setLocal(STORAGE_KEYS.borrowers, memoryCache.borrowers);
    setLocal(STORAGE_KEYS.loans, memoryCache.loans);
    setLocal(STORAGE_KEYS.payments, memoryCache.payments);
    setLocal(STORAGE_KEYS.savings, memoryCache.savings);
    setLocal(STORAGE_KEYS.overdueRecords, memoryCache.overdueRecords);
    setLocal(STORAGE_KEYS.settings, memoryCache.settings);
    localStorage.setItem(STORAGE_KEYS.initializedFlag, 'true');

    if (isIndexedDBSupported()) {
      const db = await getDB();
      const txB = db.transaction('borrowers', 'readwrite');
      if (mode === 'replace') await txB.store.clear();
      for (const b of memoryCache.borrowers) await txB.store.put(b);
      await txB.done;

      const txL = db.transaction('loans', 'readwrite');
      if (mode === 'replace') await txL.store.clear();
      for (const l of memoryCache.loans) await txL.store.put(l);
      await txL.done;

      const txP = db.transaction('payments', 'readwrite');
      if (mode === 'replace') await txP.store.clear();
      for (const p of memoryCache.payments) await txP.store.put(p);
      await txP.done;

      const txS = db.transaction('savings_transactions', 'readwrite');
      if (mode === 'replace') await txS.store.clear();
      for (const s of memoryCache.savings) await txS.store.put(s);
      await txS.done;

      await db.put('settings', { key: 'app_settings', value: memoryCache.settings });
      await db.put('settings', { key: 'overdue_records', value: memoryCache.overdueRecords });
    }

    // Reconcile borrower statuses & migrate legacy v1.2.0 backups seamlessly
    reconcileBorrowerStatuses(now, false);

    const integrity = validateDatabaseIntegrity(now);
    integrity.duplicateIdsResolved = duplicatesResolved;
    integrity.migratedFromLegacy = inspection.needsMigration;

    const overdueCount = memoryCache.borrowers.filter((b) => b.status === 'overdue_3_months').length;

    notifyChange();
    return {
      success: true,
      message: inspection.needsMigration
        ? 'Data backup versi sebelumnya berhasil dimigrasi dan dipulihkan dengan sukses.'
        : 'Seluruh data berhasil dipulihkan dengan sukses dan tervalidasi.',
      counts: {
        borrowers: memoryCache.borrowers.length,
        loans: memoryCache.loans.length,
        payments: memoryCache.payments.length,
        savings: memoryCache.savings.length,
        overdue: overdueCount,
      },
      integrity,
    };
  } catch (err: any) {
    // Rollback memory & localStorage to protect original data
    memoryCache.borrowers = snapshot.borrowers;
    memoryCache.loans = snapshot.loans;
    memoryCache.payments = snapshot.payments;
    memoryCache.savings = snapshot.savings;
    memoryCache.overdueRecords = snapshot.overdueRecords;
    memoryCache.settings = snapshot.settings;

    setLocal(STORAGE_KEYS.borrowers, snapshot.borrowers);
    setLocal(STORAGE_KEYS.loans, snapshot.loans);
    setLocal(STORAGE_KEYS.payments, snapshot.payments);
    setLocal(STORAGE_KEYS.savings, snapshot.savings);
    setLocal(STORAGE_KEYS.overdueRecords, snapshot.overdueRecords);
    setLocal(STORAGE_KEYS.settings, snapshot.settings);

    return {
      success: false,
      message: `Pemulihan dibatalkan, data asli tetap aman: ${err.message || 'Gagal memulihkan cadangan.'}`,
      counts: { borrowers: 0, loans: 0, payments: 0, savings: 0, overdue: 0 },
    };
  }
}

export async function clearAllData(): Promise<void> {
  memoryCache.borrowers = [];
  memoryCache.loans = [];
  memoryCache.payments = [];
  memoryCache.savings = [];
  memoryCache.overdueRecords = [];

  setLocal(STORAGE_KEYS.borrowers, []);
  setLocal(STORAGE_KEYS.loans, []);
  setLocal(STORAGE_KEYS.payments, []);
  setLocal(STORAGE_KEYS.savings, []);
  setLocal(STORAGE_KEYS.overdueRecords, []);
  
  // Set flag so demo data is NOT re-seeded automatically after intentional clear
  localStorage.setItem(STORAGE_KEYS.initializedFlag, 'true');

  if (isIndexedDBSupported()) {
    try {
      const db = await getDB();
      await db.clear('borrowers');
      await db.clear('loans');
      await db.clear('payments');
      await db.clear('savings_transactions');
      await db.put('settings', { key: 'overdue_records', value: [] });
    } catch (e) {
      console.warn('Error clearing IndexedDB:', e);
    }
  }

  notifyChange();
}

// -------------------------------------------------------------
// CLOUD SYNC CONFIG
// -------------------------------------------------------------
export function getSyncConfig(): CloudSyncConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.syncConfig);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    enabled: false,
    supabaseUrl: '',
    supabaseAnonKey: '',
    autoSync: false,
  };
}

export function saveSyncConfig(cfg: CloudSyncConfig): void {
  try {
    localStorage.setItem(STORAGE_KEYS.syncConfig, JSON.stringify(cfg));
  } catch {}
}

// -------------------------------------------------------------
// SEED DEMO DATA
// -------------------------------------------------------------
export function seedDemoData(): void {
  if (memoryCache.borrowers.length > 0) return;

  const b1 = addBorrower({
    name: 'Ahmad Sudirman',
    phone: '081234567890',
    address: 'Jl. Merdeka No. 10, Jakarta Pusat',
    nik_identity: '3171012345670001',
    notes: 'Pelanggan tetap - Usaha Toko Kelontong',
  });
  const b2 = addBorrower({
    name: 'Siti Rahayu',
    phone: '082345678901',
    address: 'Jl. R.E. Martadinata No. 25, Bandung',
    nik_identity: '3273012345670002',
    notes: 'Usaha Kuliner Katering',
  });
  const b3 = addBorrower({
    name: 'Budi Santoso',
    phone: '083456789012',
    address: 'Jl. Pemuda No. 5, Surabaya',
    nik_identity: '3578012345670003',
    notes: 'Kolega bisnis',
  });

  // Loans: Pokok + Bunga Dinamis 20% + Tabungan 5%
  const l1 = addLoan({
    borrower_id: b1.id,
    principal_amount: 1000000,
    interest_rate: 20,
    interest_fee: 200000,
    total_due: 1200000,
    loan_date: '2026-09-01T08:00:00.000Z',
    notes: 'Pinjaman modal usaha',
  });

  const l2 = addLoan({
    borrower_id: b2.id,
    principal_amount: 2000000,
    interest_rate: 20,
    interest_fee: 400000,
    total_due: 2400000,
    loan_date: '2026-09-10T10:30:00.000Z',
    notes: 'Pelunasan peralatan dapur',
  });

  const l3 = addLoan({
    borrower_id: b3.id,
    principal_amount: 5000000,
    interest_rate: 20,
    interest_fee: 1000000,
    total_due: 6000000,
    loan_date: '2026-09-15T14:15:00.000Z',
    notes: 'Pinjaman stok bengkel',
  });

  // Payments
  addPayment({
    loan_id: l1.id,
    borrower_id: b1.id,
    payment_date: '2026-09-20T09:00:00.000Z',
    amount: 300000,
    payment_method: 'Transfer Bank',
    notes: 'Cicilan ke-1',
  });

  addPayment({
    loan_id: l2.id,
    borrower_id: b2.id,
    payment_date: '2026-09-25T11:00:00.000Z',
    amount: 2400000,
    payment_method: 'Transfer Bank',
    notes: 'Pelunasan penuh',
  });
}

// -------------------------------------------------------------
// CHANGELOG & VERSION SEEN TRACKING
// -------------------------------------------------------------
export function getLastSeenChangelogVersion(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.lastSeenChangelogVersion);
  } catch {
    return null;
  }
}

export function setLastSeenChangelogVersion(version: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.lastSeenChangelogVersion, version);
  } catch (e) {
    console.warn('Could not save last seen changelog version:', e);
  }
}

export function getPaymentsByBorrower(borrowerId: string): Payment[] {
  const loans = getLoansByBorrower(borrowerId);
  const loanIds = new Set(loans.map((l) => l.id));
  return getPayments().filter(
    (p) => p.borrower_id === borrowerId || loanIds.has(p.loan_id)
  );
}

