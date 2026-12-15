import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search, Edit2, Trash2, X, Phone, MapPin,
  CreditCard, ChevronRight, UserPlus, CheckCircle2,
  AlertCircle, Percent, PiggyBank, AlertTriangle, ArrowRight, Wallet
} from 'lucide-react';
import { Borrower, Loan, Payment } from '../types';
import { formatCurrency, getTodayISO, getNowISO, formatDate } from '../utils';
import {
  addBorrower, updateBorrower, deleteBorrower,
  addLoan, addPayment, subscribeDataChanges,
  getAppSettings, getPayments, getBorrowerEvaluations, syncBorrowerStatuses
} from '../services/storage';
import { BorrowerEvaluation } from '../services/overdue';

type BorrowerTab = 'active' | 'paid_off';

export default function Borrowers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [evaluations, setEvaluations] = useState<BorrowerEvaluation[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<BorrowerTab>('active');

  // Borrower Modal State
  const [showBorrowerModal, setShowBorrowerModal] = useState(false);
  const [editBorrowerId, setEditBorrowerId] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State: Profile & Initial Loan
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [nik, setNik] = useState('');
  const [notes, setNotes] = useState('');

  const [includeLoan, setIncludeLoan] = useState(true);
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState<number>(20);
  const [savingsRate, setSavingsRate] = useState<number>(5);
  const [loanNotes, setLoanNotes] = useState('');

  // Quick Payment on Card State: Map of borrowerId -> payment input value
  const [quickPayInputs, setQuickPayInputs] = useState<Record<string, string>>({});
  const [quickPaySubmitting, setQuickPaySubmitting] = useState<Record<string, boolean>>({});
  const [notification, setNotification] = useState<{ id: string; success: boolean; text: string } | null>(null);

  const loadData = () => {
    setEvaluations(getBorrowerEvaluations());
    setPayments(getPayments());
  };

  useEffect(() => {
    syncBorrowerStatuses();
    loadData();
    const settings = getAppSettings();
    setInterestRate(settings.defaultInterestRate);
    setSavingsRate(settings.defaultSavingsRate);

    const unsub = subscribeDataChanges(loadData);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'add') {
      resetBorrowerForm();
      setShowBorrowerModal(true);
    }
    const tabParam = searchParams.get('tab');
    if (tabParam === 'paid_off') {
      setActiveTab('paid_off');
    } else if (tabParam === 'active') {
      setActiveTab('active');
    }
  }, [searchParams]);

  const resetBorrowerForm = () => {
    const settings = getAppSettings();
    setName('');
    setPhone('');
    setAddress('');
    setNik('');
    setNotes('');
    setPrincipal('');
    setInterestRate(settings.defaultInterestRate);
    setSavingsRate(settings.defaultSavingsRate);
    setLoanNotes('');
    setEditBorrowerId(null);
    setIncludeLoan(true);
  };

  const handleSaveBorrower = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      if (editBorrowerId) {
        updateBorrower(editBorrowerId, {
          name: name.trim(),
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          nik_identity: nik.trim() || undefined,
          notes: notes.trim() || undefined,
        });
      } else {
        const newBorrower = addBorrower({
          name: name.trim(),
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          nik_identity: nik.trim() || undefined,
          notes: notes.trim() || undefined,
        });

        if (includeLoan && principal && Number(principal) > 0) {
          const principalNum = Math.round(Number(principal));
          const rateNum = Number(interestRate) >= 0 ? Number(interestRate) : 20;
          const feeNum = Math.round((principalNum * rateNum) / 100);
          const totalDue = principalNum + feeNum;
          const savRate = Number(savingsRate) >= 0 ? Number(savingsRate) : 5;
          const savAmt = Math.round((principalNum * savRate) / 100);

          addLoan({
            borrower_id: newBorrower.id,
            principal_amount: principalNum,
            interest_rate: rateNum,
            interest_fee: feeNum,
            total_due: totalDue,
            savings_deposit_rate: savRate,
            savings_deposit_amount: savAmt,
            loan_date: getNowISO(),
            notes: loanNotes.trim() || undefined,
          });
        }
      }

      setShowBorrowerModal(false);
      resetBorrowerForm();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (b: Borrower) => {
    setEditBorrowerId(b.id);
    setName(b.name);
    setPhone(b.phone || '');
    setAddress(b.address || '');
    setNik(b.nik_identity || '');
    setNotes(b.notes || '');
    setIncludeLoan(false);
    setShowBorrowerModal(true);
  };

  const handleDelete = (id: string) => {
    deleteBorrower(id);
    setShowDeleteConfirm(null);
  };

  // Direct quick payment from card
  const handleQuickPayment = (borrowerId: string, borrowerName: string, activeLoans: Loan[], remainingTotal: number) => {
    const rawVal = quickPayInputs[borrowerId];
    if (!rawVal || Number(rawVal) <= 0) return;

    const amountNum = Math.round(Number(rawVal));

    if (activeLoans.length === 0) {
      alert('Peminjam ini tidak memiliki pinjaman aktif / belum lunas.');
      return;
    }

    if (amountNum > remainingTotal) {
      if (!confirm(`Jumlah pembayaran (${formatCurrency(amountNum)}) melebihi sisa tagihan (${formatCurrency(remainingTotal)}). Lanjutkan?`)) {
        return;
      }
    }

    setQuickPaySubmitting((prev) => ({ ...prev, [borrowerId]: true }));

    try {
      const targetLoan = activeLoans[0];

      addPayment({
        loan_id: targetLoan.id,
        borrower_id: borrowerId,
        payment_date: getNowISO(),
        amount: amountNum,
        payment_method: 'Tunai',
        notes: 'Pembayaran cepat dari daftar peminjam',
      });

      // Reset input field immediately on success
      setQuickPayInputs((prev) => ({ ...prev, [borrowerId]: '' }));

      setNotification({
        id: borrowerId,
        success: true,
        text: `Pembayaran ${formatCurrency(amountNum)} untuk ${borrowerName} berhasil dicatat!`,
      });

      setTimeout(() => {
        setNotification((prev) => (prev?.id === borrowerId ? null : prev));
      }, 3500);
    } catch (err: any) {
      setNotification({
        id: borrowerId,
        success: false,
        text: 'Gagal mencatat pembayaran. Silakan coba lagi.',
      });
    } finally {
      setQuickPaySubmitting((prev) => ({ ...prev, [borrowerId]: false }));
    }
  };

  // Check today's date in YYYY-MM-DD
  const todayISO = getNowISO().split('T')[0];
  const localTodayISO = getTodayISO();

  const isPaymentToday = (paymentDate?: string) => {
    if (!paymentDate) return false;
    const dateOnly = paymentDate.split('T')[0];
    if (dateOnly === todayISO || dateOnly === localTodayISO) return true;
    try {
      const d = new Date(paymentDate);
      if (isNaN(d.getTime())) return false;
      const now = new Date();
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    } catch {
      return false;
    }
  };

  // Partition borrowers into active, overdue_3_months, paid_off
  const activeBorrowersAll = evaluations.filter((ev) => ev.status === 'active');
  const paidOffBorrowersAll = evaluations.filter((ev) => ev.status === 'paid_off');
  const overdueBorrowersAll = evaluations.filter((ev) => ev.status === 'overdue_3_months');

  // Filter by search
  const matchesSearch = (ev: BorrowerEvaluation) => {
    const q = search.toLowerCase();
    const b = ev.borrower;
    return (
      b.name.toLowerCase().includes(q) ||
      (b.phone || '').includes(q) ||
      (b.address || '').toLowerCase().includes(q) ||
      (b.nik_identity || '').includes(q)
    );
  };

  const filteredActive = activeBorrowersAll.filter(matchesSearch);
  const filteredPaidOff = paidOffBorrowersAll.filter(matchesSearch);
  const matchedOverdueSearchCount = search.trim() ? overdueBorrowersAll.filter(matchesSearch).length : 0;

  // Map today's payment status for active borrowers
  const enrichWithTodayStatus = (ev: BorrowerEvaluation) => {
    const todayPayments = ev.payments.filter((p) => isPaymentToday(p.payment_date));
    const hasPaidToday = todayPayments.length > 0;
    const totalPaidToday = todayPayments.reduce((s, p) => s + (p.amount || 0), 0);
    // Display unpaid principal for active borrowers; total historical principal for paid-off borrowers
    const displayPrincipal = ev.unpaidLoans.length > 0 ? ev.unpaidPrincipal : ev.totalPrincipal;

    return {
      ev,
      borrower: ev.borrower,
      activeLoans: ev.unpaidLoans.map((ld) => ld.loan),
      displayPrincipal,
      remaining: ev.totalRemaining,
      hasPaidToday,
      totalPaidToday,
    };
  };

  const activeItems = filteredActive.map(enrichWithTodayStatus);
  const paidOffItems = filteredPaidOff.map(enrichWithTodayStatus);

  // Group A: Belum Bayar Hari Ini (Tampil di bagian ATAS)
  const unpaidToday = activeItems
    .filter((item) => !item.hasPaidToday)
    .sort((a, b) => {
      if (a.remaining > 0 && b.remaining === 0) return -1;
      if (a.remaining === 0 && b.remaining > 0) return 1;
      return a.borrower.name.localeCompare(b.borrower.name);
    });

  // Group B: Sudah Bayar Hari Ini (Tampil di bagian BAWAH)
  const paidToday = activeItems
    .filter((item) => item.hasPaidToday)
    .sort((a, b) => a.borrower.name.localeCompare(b.borrower.name));

  const previewPrincipal = principal && Number(principal) > 0 ? Number(principal) : 0;
  const previewFee = Math.round((previewPrincipal * (Number(interestRate) || 0)) / 100);
  const previewDue = previewPrincipal + previewFee;
  const previewSavings = Math.round((previewPrincipal * (Number(savingsRate) || 0)) / 100);

  // Render Borrower Card (Displays Pinjaman Pokok & Sisa Tagihan clearly, NO savings badge)
  const renderBorrowerCard = (item: ReturnType<typeof enrichWithTodayStatus>) => {
    const { ev, borrower: b, activeLoans, displayPrincipal, remaining, hasPaidToday, totalPaidToday } = item;
    const isSubmittingQuick = !!quickPaySubmitting[b.id];
    const currentInput = quickPayInputs[b.id] || '';
    const isPaidOff = ev.status === 'paid_off' || (ev.loans.length > 0 && remaining === 0);

    return (
      <div
        key={b.id}
        className="card p-4.5 bg-[#1e293b] border-slate-700/80 hover:border-slate-600 transition-all flex flex-col gap-3"
      >
        {/* Top Row: Borrower Identity & Principal / Remaining Figures */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white font-bold flex items-center justify-center flex-shrink-0 text-lg shadow-md mt-0.5">
              {b.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/borrowers/${b.id}`}
                  className="text-lg sm:text-xl font-bold text-white hover:text-emerald-400 break-words leading-snug"
                >
                  {b.name}
                </Link>
                {isPaidOff && (
                  <span className="badge badge-success text-[10px]">Lunas</span>
                )}
                {hasPaidToday && (
                  <span className="badge badge-success text-[10px] flex items-center gap-1 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Sudah Bayar Hari Ini {totalPaidToday > 0 ? `(${formatCurrency(totalPaidToday)})` : ''}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-slate-400 mt-1">
                {b.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" /> {b.phone}
                  </span>
                )}
                {b.address && (
                  <span className="flex items-center gap-1 break-words">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" /> {b.address}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Pinjaman Pokok, Sisa Tagihan, & Action Buttons */}
          <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-5 border-t sm:border-t-0 border-slate-700/60 pt-2.5 sm:pt-0 flex-shrink-0">
            <div className="flex items-center gap-4 sm:gap-5">
              <div className="text-left sm:text-right">
                <span className="text-[11px] text-slate-400 flex items-center sm:justify-end gap-1">
                  <Wallet className="w-3 h-3 text-blue-400" /> Pinjaman Pokok:
                </span>
                <span className="text-sm sm:text-base font-bold text-slate-100 block">
                  {formatCurrency(displayPrincipal)}
                </span>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[11px] text-slate-400 block">Sisa Tagihan:</span>
                <span className={`text-sm sm:text-base font-extrabold block ${remaining > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {formatCurrency(remaining)}
                </span>
              </div>
            </div>

            {/* Action buttons Edit / Delete */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleEdit(b)}
                className="btn-secondary p-2 text-blue-400 hover:text-blue-300 rounded-lg text-xs"
                title="Edit Peminjam"
              >
                <Edit2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowDeleteConfirm(b.id)}
                className="btn-secondary p-2 text-red-400 hover:text-red-300 rounded-lg text-xs"
                title="Hapus Peminjam"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Row: Direct Payment Input & Action Buttons */}
        <div className="pt-2 border-t border-slate-700/60 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <input
              type="number"
              placeholder={remaining === 0 ? "Pinjaman lunas" : "Masukkan nominal pembayaran tunai (Rp)..."}
              value={currentInput}
              onChange={(e) =>
                setQuickPayInputs({ ...quickPayInputs, [b.id]: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleQuickPayment(b.id, b.name, activeLoans, remaining);
                }
              }}
              disabled={remaining === 0 || isSubmittingQuick}
              className="input-field text-xs py-2 bg-slate-900/80 border-slate-700 placeholder:text-slate-500 disabled:opacity-40"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleQuickPayment(b.id, b.name, activeLoans, remaining)}
              disabled={!currentInput || Number(currentInput) <= 0 || remaining === 0 || isSubmittingQuick}
              className="btn-primary text-xs py-2 px-3.5 flex-1 sm:flex-initial flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40"
            >
              <CreditCard className="w-3.5 h-3.5" />
              {isSubmittingQuick ? 'Menyimpan...' : 'Catat Pembayaran'}
            </button>

            <Link
              to={`/borrowers/${b.id}`}
              className="btn-secondary text-xs py-2 px-3.5 flex items-center justify-center gap-1 whitespace-nowrap text-slate-200"
            >
              Detail & Tabungan <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Notification toast if any for this card */}
        {notification && notification.id === b.id && (
          <div
            className={`p-2.5 rounded-lg text-xs flex items-center gap-2 animate-in fade-in duration-200 ${
              notification.success
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/80'
                : 'bg-red-950/70 text-red-300 border border-red-800/80'
            }`}
          >
            {notification.success ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
            )}
            <span>{notification.text}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Data Peminjam</h1>
          <p className="text-xs text-slate-400 mt-1">
            Kelola Peminjam Aktif dan Pinjaman Lunas, pantau status pembayaran hari ini, dan catat angsuran langsung dari kartu peminjam
          </p>
        </div>
        <button
          onClick={() => {
            resetBorrowerForm();
            setShowBorrowerModal(true);
          }}
          className="btn-primary flex items-center gap-1.5 text-xs shadow-xs"
        >
          <UserPlus className="w-4 h-4" /> Tambah Peminjam Baru
        </button>
      </div>

      {/* Category Tabs + Overdue Shortcut Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setActiveTab('active');
              setSearchParams({});
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 ${
              activeTab === 'active'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            <span>Peminjam Aktif</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'active' ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-300'
            }`}>
              {activeBorrowersAll.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('paid_off');
              setSearchParams({ tab: 'paid_off' });
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 ${
              activeTab === 'paid_off'
                ? 'bg-teal-600 text-white shadow-md shadow-teal-950/40'
                : 'bg-slate-800/80 text-slate-400 hover:text-white'
            }`}
          >
            <span>Pinjaman Lunas</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'paid_off' ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-300'
            }`}>
              {paidOffBorrowersAll.length}
            </span>
          </button>
        </div>

        {overdueBorrowersAll.length > 0 && (
          <Link
            to="/overdue"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-red-950/40 text-red-300 border border-red-800/60 hover:bg-red-950/70 transition-all flex items-center gap-2 self-start sm:self-auto"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
            <span>Tunggakan 3 Bulan: <strong>{overdueBorrowersAll.length}</strong> Peminjam</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Cari nama peminjam, nomor HP, atau NIK..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field pl-10 text-sm"
        />
      </div>

      {/* Search match notice for overdue borrowers */}
      {matchedOverdueSearchCount > 0 && (
        <div className="p-3 rounded-xl bg-red-950/30 border border-red-800/50 text-xs text-red-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            Ditemukan <strong>{matchedOverdueSearchCount}</strong> peminjam yang cocok pada daftar <strong>Tunggakan 3 Bulan</strong>.
          </span>
          <Link to="/overdue" className="text-red-300 hover:text-white font-bold underline whitespace-nowrap">
            Buka Tunggakan 3 Bulan
          </Link>
        </div>
      )}

      {/* Tab Content */}
      {activeTab === 'active' ? (
        filteredActive.length === 0 ? (
          <div className="card p-12 text-center text-slate-500 text-xs">
            {search
              ? `Tidak ada peminjam aktif yang sesuai dengan pencarian "${search}".`
              : 'Tidak ada data peminjam aktif saat ini.'}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Section 1: Belum Bayar Hari Ini (Tampil di bagian ATAS) */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-amber-500/20">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                  <h2 className="text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                    Belum Bayar Hari Ini
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    {unpaidToday.length}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Prioritas Penagihan Hari Ini
                </span>
              </div>

              {unpaidToday.length === 0 ? (
                <div className="card p-6 text-center bg-slate-900/40 border-slate-800 text-slate-400 text-xs flex flex-col items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  <span>Semua peminjam aktif sudah menyelesaikan pembayaran hari ini!</span>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {unpaidToday.map(renderBorrowerCard)}
                </div>
              )}
            </section>

            {/* Section 2: Sudah Bayar Hari Ini (Tampil di bagian BAWAH) */}
            <section className="space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-emerald-500/20">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <h2 className="text-sm font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                    Sudah Bayar Hari Ini
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    {paidToday.length}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Selesai Dicatat Hari Ini
                </span>
              </div>

              {paidToday.length === 0 ? (
                <div className="card p-6 text-center bg-slate-900/40 border-slate-800 text-slate-400 text-xs">
                  Belum ada pembayaran peminjam aktif yang tercatat pada hari ini ({formatDate(getNowISO())}).
                </div>
              ) : (
                <div className="space-y-3.5">
                  {paidToday.map(renderBorrowerCard)}
                </div>
              )}
            </section>
          </div>
        )
      ) : (
        /* Paid Off Tab */
        paidOffItems.length === 0 ? (
          <div className="card p-12 text-center text-slate-500 text-xs">
            {search
              ? `Tidak ada peminjam lunas yang sesuai dengan pencarian "${search}".`
              : 'Belum ada peminjam yang seluruh pinjamannya lunas.'}
          </div>
        ) : (
          <div className="space-y-3.5">
            {paidOffItems
              .sort((a, b) => a.borrower.name.localeCompare(b.borrower.name))
              .map(renderBorrowerCard)}
          </div>
        )
      )}

      {/* Add / Edit Borrower Modal */}
      {showBorrowerModal && (
        <div className="modal-overlay" onClick={() => setShowBorrowerModal(false)}>
          <div className="modal-content max-w-lg w-full bg-[#1e293b] border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4 border-b border-slate-700 pb-3">
              <h2 className="text-base font-bold text-white">
                {editBorrowerId ? 'Edit Profil Peminjam' : 'Tambah Peminjam Baru'}
              </h2>
              <button onClick={() => setShowBorrowerModal(false)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBorrower} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-300">Nama Lengkap Peminjam *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field text-sm"
                  required
                  placeholder="Contoh: Ahmad Sudirman"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-300">Nomor WhatsApp / HP</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="input-field text-xs"
                    placeholder="081234567890"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-300">NIK KTP (Opsional)</label>
                  <input
                    type="text"
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    className="input-field text-xs"
                    placeholder="16 digit NIK"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-300">Alamat</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="input-field text-xs"
                  placeholder="Jl. Merdeka No. 10..."
                />
              </div>

              {/* Initial Loan Section if adding new borrower */}
              {!editBorrowerId && (
                <div className="border-t border-slate-700 pt-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs font-bold text-emerald-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeLoan}
                        onChange={(e) => setIncludeLoan(e.target.checked)}
                        className="rounded text-emerald-500"
                      />
                      <span>BUAT PINJAMAN PERTAMA SEKALIGUS</span>
                    </label>
                  </div>

                  {includeLoan && (
                    <div className="space-y-3 p-3.5 rounded-xl bg-slate-900/60 border border-slate-700/80">
                      <div>
                        <label className="block text-xs font-semibold mb-1 text-slate-300">
                          Jumlah Pinjaman Pokok (Rp) *
                        </label>
                        <input
                          type="number"
                          value={principal}
                          onChange={(e) => setPrincipal(e.target.value)}
                          className="input-field text-xs"
                          required={includeLoan}
                          min="1000"
                          step="1000"
                          placeholder="Contoh: 1000000"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1 text-slate-300 flex items-center gap-1">
                            <Percent className="w-3.5 h-3.5 text-purple-400" />
                            Bunga (%) *
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              value={interestRate}
                              onChange={(e) => setInterestRate(Number(e.target.value))}
                              className="input-field text-xs pr-7"
                              min="0"
                              max="100"
                              step="0.5"
                              required={includeLoan}
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">%</span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold mb-1 text-slate-300 flex items-center gap-1">
                            <PiggyBank className="w-3.5 h-3.5 text-emerald-400" />
                            Tabungan Otomatis (%) *
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              value={savingsRate}
                              onChange={(e) => setSavingsRate(Number(e.target.value))}
                              className="input-field text-xs pr-7"
                              min="0"
                              max="100"
                              step="0.5"
                              required={includeLoan}
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">%</span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1 text-slate-300">
                          Catatan Pinjaman
                        </label>
                        <input
                          type="text"
                          value={loanNotes}
                          onChange={(e) => setLoanNotes(e.target.value)}
                          className="input-field text-xs"
                          placeholder="Keperluan pinjaman..."
                        />
                      </div>

                      {previewPrincipal > 0 && (
                        <div className="p-3 rounded-lg bg-emerald-950/40 text-xs space-y-1.5 border border-emerald-800/80">
                          <div className="flex justify-between">
                            <span className="text-slate-400">Pokok Pinjaman:</span>
                            <span className="font-semibold text-slate-200">
                              {formatCurrency(previewPrincipal)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Nominal Bunga ({interestRate}%):</span>
                            <span className="font-semibold text-purple-400">
                              {formatCurrency(previewFee)}
                            </span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-emerald-800/60">
                            <span className="text-slate-300 font-bold">TOTAL TAGIHAN:</span>
                            <span className="font-bold text-emerald-400 text-sm">
                              {formatCurrency(previewDue)}
                            </span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-dashed border-emerald-800/60 text-emerald-300">
                            <span className="flex items-center gap-1 text-[11px]">
                              <PiggyBank className="w-3.5 h-3.5" /> Tambahan Tabungan ({savingsRate}%):
                            </span>
                            <span className="font-bold text-xs">
                              +{formatCurrency(previewSavings)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1 text-slate-300">Catatan Peminjam</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="input-field text-xs"
                  rows={2}
                  placeholder="Keterangan tambahan..."
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary flex-1 text-xs disabled:opacity-50"
                >
                  {isSubmitting ? 'Menyimpan...' : editBorrowerId ? 'Simpan Perubahan' : 'Simpan Peminjam'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBorrowerModal(false)}
                  className="btn-secondary flex-1 text-xs"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="modal-overlay" onClick={() => setShowDeleteConfirm(null)}>
          <div className="modal-content max-w-sm bg-[#1e293b] border-slate-700" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-bold mb-2 text-red-400">Hapus Data Peminjam?</h2>
            <p className="text-xs mb-4 text-slate-400">
              Semua riwayat pinjaman, pembayaran, dan tabungan terkait peminjam ini juga akan dihapus permanen.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => handleDelete(showDeleteConfirm)}
                className="btn-danger flex-1 text-xs"
              >
                Ya, Hapus
              </button>
              <button
                onClick={() => setShowDeleteConfirm(null)}
                className="btn-secondary flex-1 text-xs"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
