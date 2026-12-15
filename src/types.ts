export type LoanStatus = 'lunas' | 'belum_lunas';
export type BorrowerStatus = 'active' | 'overdue_3_months' | 'paid_off';
export type PaymentMethod = 'Tunai' | 'Transfer Bank' | 'E-Wallet' | 'Tabungan' | 'Lainnya';
export type SyncStatus = 'synced' | 'pending' | 'failed';

export type SavingsTransactionType = 'deposit_loan' | 'payment_usage' | 'withdrawal' | 'adjustment';

export interface SavingsTransaction {
  id: string;
  borrower_id: string;
  loan_id?: string;
  payment_id?: string;
  type: SavingsTransactionType;
  amount: number;
  date: string;
  notes?: string;
  created_at: string;
  sync_status?: SyncStatus;
}

export interface BorrowerSavingsSummary {
  totalDeposited: number;
  totalUsed: number;
  totalWithdrawn: number;
  currentBalance: number;
}

export type BorrowerRecoveryStatus = 'normal' | 'overdue' | 'recovered' | 'paid_off';

export interface LoanStatusHistoryEntry {
  status: LoanStatus;
  changed_at: string;
  reason?: string;
}

export interface OverdueRecord {
  id: string; // borrower_id
  borrower_id: string;
  borrower_name: string;
  last_payment_date: string | null;
  overdue_started_at: string;
  overdue_duration_days: number;
  overdue_duration_months: number;
  overdue_duration_label: string;
  total_principal: number;
  remaining_principal: number;
  total_paid: number;
  total_remaining: number;
  recovery_status: BorrowerRecoveryStatus;
  recovered_at?: string;
  updated_at: string;
}

export interface Borrower {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  nik_identity?: string;
  notes?: string;
  status?: BorrowerStatus;
  overdue_since?: string;
  recovery_status?: BorrowerRecoveryStatus;
  last_recovered_at?: string;
  created_at: string;
  updated_at: string;
  sync_status?: SyncStatus;
}

export interface Loan {
  id: string;
  borrower_id: string;
  principal_amount: number;
  interest_rate: number; // Persentase bunga snapshot saat pinjaman dibuat (default 20%)
  interest_fee: number; // Jasa Pinjam dalam Rupiah = pokok * (bunga / 100)
  total_due: number; // Pokok + Jasa Pinjam
  loan_date: string; // Tanggal & waktu otomatis transaksi pinjaman
  notes?: string;
  status: LoanStatus;
  status_history?: LoanStatusHistoryEntry[];
  savings_deposit_rate?: number; // Persentase tabungan snapshot (default 5%)
  savings_deposit_amount?: number; // Nominal tabungan yang diberikan otomatis
  created_at: string;
  updated_at: string;
  sync_status?: SyncStatus;
  // Legacy optional fields for backward compatibility
  interest_type?: string;
  tenor_months?: number;
  due_date?: string;
  total_interest?: number;
}

export interface Payment {
  id: string;
  loan_id: string;
  borrower_id?: string;
  receipt_no?: string;
  payment_date: string; // Tanggal & waktu otomatis transaksi pembayaran
  amount: number;
  payment_method?: PaymentMethod | string;
  is_savings_payment?: boolean; // Penanda pembayaran menggunakan saldo tabungan
  notes?: string;
  created_at: string;
  sync_status?: SyncStatus;
}

export interface LoanWithBorrower extends Loan {
  borrower_name: string;
  borrower_phone?: string;
  borrower_address?: string;
  total_paid: number;
  total_paid_cash: number;
  total_paid_savings: number;
  remaining: number;
  payments_count?: number;
}

export interface AppSettings {
  defaultInterestRate: number; // default 20%
  defaultSavingsRate: number; // default 5%
  appName?: string;
  updated_at?: string;
}

export interface CategoryFinancialStats {
  borrowersCount: number;
  loansCount: number;
  unpaidLoansCount: number;
  paidLoansCount: number;
  totalPrincipal: number;
  unpaidPrincipal: number;
  remainingPrincipal: number;
  totalInterestFee: number;
  totalDue: number;
  totalPaid: number;
  totalPaidCash: number;
  totalPaidSavings: number;
  totalRemaining: number;
  totalSavingsBalance: number;
}

export interface DashboardStats {
  totalPrincipal: number;
  totalInterestFee: number;
  totalDue: number;
  totalPaid: number;
  totalPaidCash: number;
  totalPaidSavings: number;
  totalSavingsBalance: number;
  totalRemaining: number;
  totalBorrowers: number;
  activeBorrowersCount: number;
  overdueBorrowersCount: number;
  paidOffBorrowersCount: number;
  unpaidLoans: number;
  paidLoans: number;
  recoveryRate: number;
  active: CategoryFinancialStats;
  overdue: CategoryFinancialStats;
  paidOff: CategoryFinancialStats;
  combined: CategoryFinancialStats;
}

export interface BackupPreferences {
  last_seen_changelog_version?: string | null;
  cloud_sync_enabled?: boolean;
}

export interface DatabaseBackup {
  app: 'DanaNote';
  version: number;
  app_version?: string;
  exported_at: string;
  data: {
    borrowers: Borrower[];
    loans: Loan[];
    payments: Payment[];
    savings_transactions?: SavingsTransaction[];
    overdue_records?: OverdueRecord[];
    settings?: AppSettings;
    preferences?: BackupPreferences;
  };
  summary?: {
    borrowers_total: number;
    active_borrowers: number;
    overdue_borrowers: number;
    paid_off_borrowers: number;
    loans_total: number;
    payments_total: number;
    savings_transactions_total: number;
    total_principal: number;
    total_paid: number;
    total_remaining: number;
    total_savings_balance: number;
  };
  checksum?: string;
}

export interface BackupValidationResult {
  isValid: boolean;
  fileName: string;
  appName: string;
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  needsMigration: boolean;
  errors: string[];
  warnings: string[];
  counts: {
    borrowers: number;
    activeBorrowers: number;
    overdueBorrowers: number;
    paidOffBorrowers: number;
    loans: number;
    payments: number;
    savings: number;
    overdueRecords: number;
  };
}

export interface RestoreIntegrityReport {
  isConsistent: boolean;
  orphanLoansRemovedOrFlagged: number;
  orphanPaymentsCount: number;
  duplicateIdsResolved: number;
  migratedFromLegacy: boolean;
  borrowersByStatus: {
    active: number;
    overdue_3_months: number;
    paid_off: number;
  };
  warnings: string[];
}

export interface CloudSyncConfig {
  enabled: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  userId?: string;
}

