import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Search, Phone, MapPin, Calendar, Clock,
  Wallet, CreditCard, Eye, History, RotateCcw, ArrowRight,
  CheckCircle2, X, PiggyBank, FileText, AlertCircle, ShieldCheck
} from 'lucide-react';
import { BorrowerEvaluation } from '../services/overdue';
import {
  getOverdueBorrowers, subscribeDataChanges, getBorrowerSavings,
  restoreBorrowerToActive, addPayment, syncBorrowerStatuses
} from '../services/storage';
import { formatCurrency, formatDate, formatDateTime, getNowISO } from '../utils';
import { PaymentMethod } from '../types';

export default function OverdueBorrowers() {
  const [overdueList, setOverdueList] = useState<BorrowerEvaluation[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'duration_desc' | 'remaining_desc' | 'name_asc'>('duration_desc');

  // Modals state
  const [historyBorrower, setHistoryBorrower] = useState<BorrowerEvaluation | null>(null);
  const [detailBorrower, setDetailBorrower] = useState<BorrowerEvaluation | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BorrowerEvaluation | null>(null);

  // Restore / Quick Recovery Payment Form State
  const [payLoanId, setPayLoanId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Tunai');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Toast Notification
  const [toast, setToast] = useState<{ success: boolean; text: string } | null>(null);

  const loadData = () => {
    setOverdueList(getOverdueBorrowers());
  };

  useEffect(() => {
    syncBorrowerStatuses();
    loadData();
    const unsub = subscribeDataChanges(loadData);
    return () => unsub();
  }, []);

  const showToast = (success: boolean, text: string) => {
    setToast({ success, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Filtered & sorted list
  const filtered = overdueList
    .filter((ev) => {
      const q = search.toLowerCase();
      return (
        ev.borrower.name.toLowerCase().includes(q) ||
        (ev.borrower.phone || '').includes(q) ||
        (ev.borrower.address || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'remaining_desc') {
        return b.totalRemaining - a.totalRemaining;
      }
      if (sortBy === 'name_asc') {
        return a.borrower.name.localeCompare(b.borrower.name);
      }
      // duration_desc: longest unpaid duration first
      const daysA = a.elapsedSinceReference?.totalDays || 0;
      const daysB = b.elapsedSinceReference?.totalDays || 0;
      return daysB - daysA;
    });

  // Dynamic Summary Totals from Database
  const totalOverdueCount = overdueList.length;
  const totalRemainingPrincipal = overdueList.reduce((s, ev) => s + ev.remainingPrincipal, 0);
  const totalPaidByOverdue = overdueList.reduce((s, ev) => s + ev.totalPaid, 0);
  const totalRemainingDue = overdueList.reduce((s, ev) => s + ev.totalRemaining, 0);

  const handleOpenRestore = (ev: BorrowerEvaluation) => {
    if (ev.canRestoreToActive) {
      const result = restoreBorrowerToActive(ev.borrower.id);
      showToast(result.success, result.message);
      return;
    }

    // Open recovery payment modal
    setRestoreTarget(ev);
    const firstUnpaid = ev.unpaidLoans[0]?.loan.id || '';
    setPayLoanId(firstUnpaid);
    setPayAmount('');
    setPayMethod('Tunai');
    setPayNotes('Pembayaran pemulihan dari Tunggakan 3 Bulan');
    setPayError(null);
  };

  const handleSubmitRecoveryPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget || !payLoanId || !payAmount || Number(payAmount) <= 0 || isSubmitting) return;

    setPayError(null);
    const amountNum = Math.round(Number(payAmount));
    const isSavings = payMethod === 'Tabungan';
    const savingsBalance = getBorrowerSavings(restoreTarget.borrower.id).currentBalance;
    const targetLoanDetail = restoreTarget.unpaidLoans.find((ld) => ld.loan.id === payLoanId);

    if (isSavings && amountNum > savingsBalance) {
      setPayError(`Saldo tabungan tidak mencukupi. Saldo tersedia: ${formatCurrency(savingsBalance)}`);
      return;
    }

    if (targetLoanDetail && amountNum > targetLoanDetail.remaining) {
      if (isSavings) {
        setPayError(`Pembayaran dengan tabungan tidak boleh melebihi sisa tagihan (${formatCurrency(targetLoanDetail.remaining)}).`);
        return;
      }
      if (!confirm(`Nominal pembayaran (${formatCurrency(amountNum)}) melebihi sisa tagihan pinjaman ini (${formatCurrency(targetLoanDetail.remaining)}). Lanjutkan?`)) {
        return;
      }
    }

    setIsSubmitting(true);
    try {
      addPayment({
        loan_id: payLoanId,
        borrower_id: restoreTarget.borrower.id,
        payment_date: getNowISO(),
        amount: amountNum,
        payment_method: payMethod,
        is_savings_payment: isSavings,
        notes: payNotes.trim() || 'Pembayaran pemulihan dari Tunggakan 3 Bulan',
      });

      const borrowerName = restoreTarget.borrower.name;
      const isNowFull = targetLoanDetail && amountNum >= targetLoanDetail.remaining && restoreTarget.unpaidLoans.length === 1;

      setRestoreTarget(null);
      showToast(
        true,
        isNowFull
          ? `Pembayaran dicatat! Pinjaman ${borrowerName} telah Lunas sepenuhnya.`
          : `Pembayaran ${formatCurrency(amountNum)} dicatat! ${borrowerName} otomatis dikembalikan ke Peminjam Aktif.`
      );
    } catch (err: any) {
      setPayError(err.message || 'Gagal mencatat pembayaran.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">Tunggakan 3 Bulan</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-red-500/20 text-red-300 border border-red-500/40">
              {totalOverdueCount} Peminjam
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Daftar peminjam yang tidak melakukan pembayaran selama 3 bulan berturut-turut. Seluruh riwayat pinjaman, pembayaran, & tabungan tetap tersimpan aman.
          </p>
        </div>

        <Link to="/borrowers" className="btn-secondary flex items-center gap-1.5 text-xs self-start sm:self-auto">
          <ArrowRight className="w-3.5 h-3.5 text-emerald-400" /> Lihat Peminjam Aktif
        </Link>
      </div>

      {/* Global Toast Notification */}
      {toast && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center justify-between gap-3 animate-in fade-in duration-200 ${
            toast.success
              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/80'
              : 'bg-amber-950/70 text-amber-300 border border-amber-700/80'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            )}
            <span className="font-medium">{toast.text}</span>
          </div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Ringkasan Keuangan Tunggakan (4 Summary Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4.5 bg-[#1e293b] border-red-900/50 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-red-950/60 text-red-400 border border-red-800/60 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-400">Peminjam Menunggak 3 Bulan</p>
            <p className="text-xl font-extrabold text-white mt-0.5">{totalOverdueCount} Orang</p>
          </div>
        </div>

        <div className="card p-4.5 bg-[#1e293b] border-amber-900/40 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-950/60 text-amber-400 border border-amber-800/60 flex items-center justify-center flex-shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-400">Total Sisa Pokok Pinjaman</p>
            <p className="text-xl font-extrabold text-amber-300 mt-0.5 truncate">{formatCurrency(totalRemainingPrincipal)}</p>
          </div>
        </div>

        <div className="card p-4.5 bg-[#1e293b] border-emerald-900/40 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-emerald-950/60 text-emerald-400 border border-emerald-800/60 flex items-center justify-center flex-shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-400">Total Sudah Dibayarkan</p>
            <p className="text-xl font-extrabold text-emerald-400 mt-0.5 truncate">{formatCurrency(totalPaidByOverdue)}</p>
          </div>
        </div>

        <div className="card p-4.5 bg-red-950/20 border-red-800/60 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-red-950/80 text-red-400 border border-red-700/60 flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-red-300">Total Tunggakan Belum Dibayar</p>
            <p className="text-xl font-extrabold text-red-400 mt-0.5 truncate">{formatCurrency(totalRemainingDue)}</p>
          </div>
        </div>
      </div>

      {/* Info Banner: Pemisahan Data Non-Destruktif */}
      <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex items-start gap-2.5 text-xs text-slate-300">
        <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-white">Pemisahan Portofolio Aktif & Tunggakan:</strong> Tagihan peminjam di halaman ini dipisahkan dari ringkasan Peminjam Aktif di Dashboard, namun seluruh data historis, pembayaran, bunga, dan saldo tabungan tetap tersimpan utuh. Catat pembayaran baru untuk mengembalikan peminjam secara otomatis ke daftar Peminjam Aktif.
        </p>
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama peminjam, nomor HP, atau alamat..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field pl-10 text-sm"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as any)}
          className="input-field sm:w-auto text-xs"
        >
          <option value="duration_desc">Terlama Tidak Membayar</option>
          <option value="remaining_desc">Tunggakan Terbesar</option>
          <option value="name_asc">Urutkan Nama (A-Z)</option>
        </select>
      </div>

      {/* Overdue Borrowers List */}
      {filtered.length === 0 ? (
        <div className="card p-12 text-center space-y-2 bg-[#1e293b] border-slate-700/80">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">
            {search ? 'Tidak ada peminjam tunggakan yang sesuai pencarian.' : 'Tidak ada peminjam dengan tunggakan 3 bulan'}
          </p>
          <p className="text-xs text-slate-400">
            {search ? 'Coba kata kunci pencarian lain.' : 'Semua peminjam aktif melakukan pembayaran tepat waktu atau telah melunasi pinjamannya.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((ev) => {
            const b = ev.borrower;
            const durationText = ev.elapsedSinceReference?.label || '3 bulan+';
            const savings = getBorrowerSavings(b.id);

            return (
              <div
                key={b.id}
                className="card p-5 bg-[#1e293b] border-red-900/50 hover:border-red-700/70 transition-all space-y-4"
              >
                {/* Top Header: Identity & Status */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-700/60 pb-3.5">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-red-600 to-amber-700 text-white font-bold flex items-center justify-center flex-shrink-0 text-lg shadow-md">
                      {b.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/borrowers/${b.id}`}
                          className="text-lg sm:text-xl font-bold text-white hover:text-emerald-400 break-words leading-snug"
                        >
                          {b.name}
                        </Link>
                        <span className="badge badge-danger text-[10px] font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Tunggakan 3 Bulan
                        </span>
                        <span className="badge badge-warning text-[10px]">
                          Belum Lunas ({ev.unpaidLoans.length} Pinjaman)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-400" />
                          {b.phone || 'No. HP tidak diisi'}
                        </span>
                        <span className="flex items-center gap-1.5 break-words">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                          {b.address || 'Alamat tidak diisi'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Lama Tidak Bayar Highlight */}
                  <div className="sm:text-right flex-shrink-0 bg-red-950/40 border border-red-800/50 rounded-xl px-3.5 py-2">
                    <span className="text-[10px] uppercase tracking-wider text-red-300 font-semibold block">
                      Lama Tidak Membayar
                    </span>
                    <span className="text-base font-extrabold text-red-400 flex items-center sm:justify-end gap-1.5 mt-0.5">
                      <Clock className="w-4 h-4" /> {durationText}
                    </span>
                  </div>
                </div>

                {/* Middle Grid: Dates & Financial Figures (All 11 items covered) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-blue-400" /> Tanggal Pinjaman
                    </span>
                    <span className="font-semibold text-white mt-1 block">
                      {ev.earliestUnpaidLoanDate ? formatDate(ev.earliestUnpaidLoanDate) : '-'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <History className="w-3 h-3 text-purple-400" /> Bayar Terakhir
                    </span>
                    <span className="font-semibold text-slate-200 mt-1 block">
                      {ev.lastPaymentDate ? formatDate(ev.lastPaymentDate) : 'Belum pernah bayar'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800">
                    <span className="text-[11px] text-slate-400 block">Total Pinjaman Pokok</span>
                    <span className="font-bold text-white mt-1 block">
                      {formatCurrency(ev.unpaidPrincipal)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800">
                    <span className="text-[11px] text-emerald-400 block">Total Sudah Dibayar</span>
                    <span className="font-bold text-emerald-400 mt-1 block">
                      {formatCurrency(ev.totalPaid)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-950/25 border border-amber-800/40">
                    <span className="text-[11px] text-amber-300 block">Sisa Pokok Pinjaman</span>
                    <span className="font-bold text-amber-300 mt-1 block">
                      {formatCurrency(ev.remainingPrincipal)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-red-950/35 border border-red-800/50">
                    <span className="text-[11px] text-red-300 font-semibold block">Total Tunggakan</span>
                    <span className="font-extrabold text-red-400 text-sm mt-1 block">
                      {formatCurrency(ev.totalRemaining)}
                    </span>
                  </div>
                </div>

                {/* Separated Savings Note (if borrower has savings balance) */}
                {savings.currentBalance > 0 && (
                  <div className="px-3 py-2 rounded-lg bg-teal-950/30 border border-teal-800/40 flex items-center justify-between text-[11px] text-teal-300">
                    <span className="flex items-center gap-1.5">
                      <PiggyBank className="w-3.5 h-3.5 text-teal-400" />
                      Saldo Tabungan Tersimpan (Terpisah dari tagihan pinjaman):
                    </span>
                    <strong className="text-teal-200">{formatCurrency(savings.currentBalance)}</strong>
                  </div>
                )}

                {/* Action Buttons (4 Required Buttons) */}
                <div className="pt-2 border-t border-slate-700/60 flex flex-wrap items-center gap-2">
                  <Link
                    to={`/borrowers/${b.id}`}
                    className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-400" /> Detail Pinjaman
                  </Link>

                  <button
                    onClick={() => setHistoryBorrower(ev)}
                    className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                  >
                    <History className="w-3.5 h-3.5 text-purple-400" /> Riwayat Pembayaran ({ev.payments.length})
                  </button>

                  <button
                    onClick={() => setDetailBorrower(ev)}
                    className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-amber-400" /> Lihat Detail Tunggakan
                  </button>

                  <button
                    onClick={() => handleOpenRestore(ev)}
                    className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5 ml-auto"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Kembalikan ke Peminjam Aktif
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1: Riwayat Pembayaran Peminjam */}
      {historyBorrower && (
        <div className="modal-overlay" onClick={() => setHistoryBorrower(null)}>
          <div className="modal-content max-w-2xl w-full bg-[#1e293b] border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-white">Riwayat Pembayaran — {historyBorrower.borrower.name}</h2>
                <p className="text-xs text-slate-400">Seluruh transaksi pembayaran historis yang tercatat di database</p>
              </div>
              <button onClick={() => setHistoryBorrower(null)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {historyBorrower.payments.length === 0 ? (
              <div className="p-8 text-center bg-slate-900/50 rounded-xl border border-slate-800 text-xs text-slate-400">
                Peminjam ini belum pernah melakukan transaksi pembayaran sama sekali.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto rounded-xl border border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-900/80 border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="text-left p-3 text-slate-400">Tanggal</th>
                      <th className="text-left p-3 text-slate-400">No. Kuitansi</th>
                      <th className="text-right p-3 text-slate-400">Nominal</th>
                      <th className="text-left p-3 text-slate-400">Metode</th>
                      <th className="text-left p-3 text-slate-400">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {historyBorrower.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="p-3 text-slate-200">{formatDateTime(p.payment_date)}</td>
                        <td className="p-3 font-mono text-slate-400">{p.receipt_no || '-'}</td>
                        <td className="p-3 text-right font-bold text-emerald-400">{formatCurrency(p.amount)}</td>
                        <td className="p-3">
                          <span className="badge badge-success text-[10px]">
                            {p.is_savings_payment ? 'Tabungan' : p.payment_method || 'Tunai'}
                          </span>
                        </td>
                        <td className="p-3 text-slate-400">{p.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-between items-center mt-4 pt-3 border-t border-slate-700 text-xs">
              <span className="text-slate-400">
                Total Pembayaran Historis: <strong className="text-emerald-400">{formatCurrency(historyBorrower.totalPaid)}</strong>
              </span>
              <button onClick={() => setHistoryBorrower(null)} className="btn-secondary text-xs">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Lihat Detail Tunggakan */}
      {detailBorrower && (
        <div className="modal-overlay" onClick={() => setDetailBorrower(null)}>
          <div className="modal-content max-w-2xl w-full bg-[#1e293b] border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-white">Rincian Detail Tunggakan — {detailBorrower.borrower.name}</h2>
                <p className="text-xs text-slate-400">
                  Tidak membayar selama <strong className="text-red-400">{detailBorrower.elapsedSinceReference?.label}</strong>
                </p>
              </div>
              <button onClick={() => setDetailBorrower(null)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {detailBorrower.unpaidLoans.map((ld, idx) => (
                <div key={ld.loan.id} className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="font-bold text-white">
                      Pinjaman #{idx + 1} • {formatDate(ld.loan.loan_date)}
                    </span>
                    <span className="badge badge-danger text-[10px]">Menunggak</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <span className="text-slate-400 block text-[11px]">Pokok Pinjaman</span>
                      <span className="font-semibold text-white">{formatCurrency(ld.loan.principal_amount)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Bunga ({ld.loan.interest_rate}%)</span>
                      <span className="font-semibold text-purple-400">{formatCurrency(ld.loan.interest_fee)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Total Tagihan</span>
                      <span className="font-bold text-white">{formatCurrency(ld.loan.total_due)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Sudah Dibayar</span>
                      <span className="font-bold text-emerald-400">{formatCurrency(ld.totalPaid)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Sisa Pokok</span>
                      <span className="font-bold text-amber-300">{formatCurrency(ld.remainingPrincipal)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Sisa Tunggakan</span>
                      <span className="font-extrabold text-red-400">{formatCurrency(ld.remaining)}</span>
                    </div>
                  </div>
                  {ld.loan.notes && (
                    <p className="text-[11px] text-slate-400 italic">Catatan: {ld.loan.notes}</p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-700">
              <button
                onClick={() => {
                  const target = detailBorrower;
                  setDetailBorrower(null);
                  handleOpenRestore(target);
                }}
                className="btn-primary text-xs flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Catat Pembayaran & Pulihkan
              </button>
              <button onClick={() => setDetailBorrower(null)} className="btn-secondary text-xs">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Kembalikan ke Peminjam Aktif (Catat Pembayaran Pemulihan) */}
      {restoreTarget && (
        <div className="modal-overlay" onClick={() => setRestoreTarget(null)}>
          <div className="modal-content max-w-md w-full bg-[#1e293b] border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-white">Pulihkan Peminjam ke Aktif</h2>
                <p className="text-xs text-slate-400">{restoreTarget.borrower.name}</p>
              </div>
              <button onClick={() => setRestoreTarget(null)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200 mb-4 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-400" /> Ketentuan Pemulihan Otomatis
              </p>
              <p className="text-[11px] text-amber-300/90 leading-relaxed">
                Peminjam ini tercatat belum membayar selama <strong>{restoreTarget.elapsedSinceReference?.label}</strong>. Catat transaksi pembayaran di bawah ini agar sistem secara otomatis memindahkan peminjam kembali ke daftar <strong>Peminjam Aktif</strong> (atau <strong>Lunas</strong> jika dibayar penuh) tanpa duplikasi data.
              </p>
            </div>

            {payError && (
              <div className="p-3 mb-3 rounded-lg bg-red-950/70 border border-red-800 text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{payError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitRecoveryPayment} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-300">Pilih Pinjaman *</label>
                <select
                  value={payLoanId}
                  onChange={(e) => setPayLoanId(e.target.value)}
                  className="input-field text-xs"
                  required
                >
                  {restoreTarget.unpaidLoans.map((ld, idx) => (
                    <option key={ld.loan.id} value={ld.loan.id}>
                      Pinjaman #{idx + 1} ({formatDate(ld.loan.loan_date)}) — Sisa: {formatCurrency(ld.remaining)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-300">Nominal Pembayaran (Rp) *</label>
                <input
                  type="number"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="input-field text-sm font-bold"
                  placeholder="Contoh: 250000"
                  min="1"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-300">Metode Pembayaran</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="input-field text-xs"
                >
                  <option value="Tunai">Tunai</option>
                  <option value="Transfer Bank">Transfer Bank</option>
                  <option value="E-Wallet">E-Wallet</option>
                  <option value="Tabungan">
                    Gunakan Saldo Tabungan ({formatCurrency(getBorrowerSavings(restoreTarget.borrower.id).currentBalance)})
                  </option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-300">Catatan</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary flex-1 text-xs flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmitting ? 'Memproses...' : 'Simpan & Pulihkan ke Aktif'}
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreTarget(null)}
                  className="btn-secondary text-xs px-4"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
