import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Wallet, TrendingUp, CreditCard, AlertTriangle, 
  Users, Plus, ArrowRight, Clock, Percent, PiggyBank,
  CheckCircle2, ShieldAlert, History
} from 'lucide-react';
import { formatCurrency, formatDate } from '../utils';
import { 
  getDashboardStats, getRecentPayments, getRecentLoans, 
  subscribeDataChanges, syncBorrowerStatuses
} from '../services/storage';

export default function Dashboard() {
  const [stats, setStats] = useState(getDashboardStats());
  const [recentPayments, setRecentPayments] = useState(getRecentPayments(6));
  const [recentLoans, setRecentLoans] = useState(getRecentLoans(6));

  const refreshData = () => {
    setStats(getDashboardStats());
    setRecentPayments(getRecentPayments(6));
    setRecentLoans(getRecentLoans(6));
  };

  useEffect(() => {
    syncBorrowerStatuses();
    refreshData();
    const unsub = subscribeDataChanges(refreshData);
    return () => unsub();
  }, []);

  const activeStatCards = [
    { label: 'Pinjaman Pokok (Aktif)', value: stats.active.totalPrincipal, isCurrency: true, icon: Wallet, color: 'emerald' },
    { label: 'Bunga Pinjaman (Aktif)', value: stats.active.totalInterestFee, isCurrency: true, icon: Percent, color: 'purple' },
    { label: 'Total Tagihan (Aktif)', value: stats.active.totalDue, isCurrency: true, icon: TrendingUp, color: 'blue' },
    { label: 'Pembayaran Diterima (Aktif)', value: stats.active.totalPaid, isCurrency: true, icon: CreditCard, color: 'green' },
    { label: 'Saldo Tabungan Aktif (Terpisah)', value: stats.active.totalSavingsBalance, isCurrency: true, icon: PiggyBank, color: 'teal' },
    { label: 'Sisa Tagihan Peminjam Aktif', value: stats.active.totalRemaining, isCurrency: true, icon: AlertTriangle, color: 'amber' },
  ];

  const colorMap: Record<string, string> = {
    emerald: 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/60',
    purple: 'bg-purple-950/40 text-purple-400 border border-purple-800/60',
    blue: 'bg-blue-950/40 text-blue-400 border border-blue-800/60',
    green: 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/60',
    amber: 'bg-amber-950/40 text-amber-400 border border-amber-800/60',
    red: 'bg-red-950/40 text-red-400 border border-red-800/60',
    teal: 'bg-teal-950/40 text-teal-400 border border-teal-800/60',
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Dashboard Ringkasan</h1>
          <p className="text-xs text-slate-400 mt-1">
            Pemisahan portofolio Peminjam Aktif, Tunggakan 3 Bulan, Pinjaman Lunas, dan catatan pemasukan historis secara real-time
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/borrowers?action=add" className="btn-primary flex items-center gap-1.5 text-xs shadow-xs">
            <Plus className="w-4 h-4" /> Tambah Peminjam
          </Link>
          <Link to="/payments?action=add" className="btn-secondary flex items-center gap-1.5 text-xs shadow-xs">
            <CreditCard className="w-4 h-4 text-emerald-400" /> Catat Pembayaran
          </Link>
        </div>
      </div>

      {/* Category Count Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/borrowers"
          className="card p-3.5 bg-[#1e293b] border-emerald-800/40 hover:border-emerald-600/60 flex items-center justify-between transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-950/70 text-emerald-400 border border-emerald-800/60 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Peminjam Aktif</span>
              <span className="text-base font-extrabold text-white">{stats.activeBorrowersCount} Orang</span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-emerald-400" />
        </Link>

        <Link
          to="/overdue"
          className="card p-3.5 bg-[#1e293b] border-red-800/50 hover:border-red-600/70 flex items-center justify-between transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-950/70 text-red-400 border border-red-800/60 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Tunggakan 3 Bulan</span>
              <span className="text-base font-extrabold text-red-400">{stats.overdueBorrowersCount} Orang</span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-red-400" />
        </Link>

        <Link
          to="/borrowers?tab=paid_off"
          className="card p-3.5 bg-[#1e293b] border-teal-800/40 hover:border-teal-600/60 flex items-center justify-between transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-950/70 text-teal-400 border border-teal-800/60 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Pinjaman Lunas</span>
              <span className="text-base font-extrabold text-teal-300">{stats.paidOffBorrowersCount} Orang</span>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-teal-400" />
        </Link>
      </div>

      {/* Section 1: Keuangan Peminjam Aktif */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <h2 className="text-sm font-bold text-emerald-400 uppercase tracking-wider">
              1. Keuangan Peminjam Aktif
            </h2>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Tidak mencakup peminjam Tunggakan 3 Bulan
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeStatCards.map((card, i) => (
            <div key={i} className="card p-4.5 flex items-center gap-4 bg-[#1e293b] border-slate-700/80">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 ${colorMap[card.color]}`}>
                <card.icon className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-400 truncate">{card.label}</p>
                <p className="text-lg md:text-xl font-extrabold mt-0.5 tracking-tight text-white truncate">
                  {card.isCurrency ? formatCurrency(card.value as number) : card.value}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Keuangan Tunggakan (Tunggakan 3 Bulan) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
            <h2 className="text-sm font-bold text-red-400 uppercase tracking-wider">
              2. Keuangan Tunggakan (3 Bulan)
            </h2>
          </div>
          <Link to="/overdue" className="text-xs text-red-400 hover:text-red-300 font-semibold flex items-center gap-1">
            Lihat Detail Tunggakan <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="card p-4.5 bg-gradient-to-br from-red-950/20 via-[#1e293b] to-[#1e293b] border-red-900/50">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Peminjam Menunggak</span>
              <span className="text-base font-extrabold text-white mt-1 block">
                {stats.overdue.borrowersCount} Peminjam
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Total Pokok Tunggakan</span>
              <span className="text-base font-extrabold text-white mt-1 block truncate">
                {formatCurrency(stats.overdue.totalPrincipal)}
              </span>
              <span className="text-[10px] text-amber-300/90 mt-0.5 block">
                Sisa Pokok: {formatCurrency(stats.overdue.remainingPrincipal)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[11px] text-emerald-400 block">Sudah Dibayar (Historis)</span>
              <span className="text-base font-extrabold text-emerald-400 mt-1 block truncate">
                {formatCurrency(stats.overdue.totalPaid)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/50">
              <span className="text-[11px] text-red-300 font-semibold block">Sisa Tunggakan Belum Bayar</span>
              <span className="text-base font-extrabold text-red-400 mt-1 block truncate">
                {formatCurrency(stats.overdue.totalRemaining)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 col-span-2 sm:col-span-1">
              <span className="text-[11px] text-teal-400 block">Tabungan (Terpisah)</span>
              <span className="text-base font-extrabold text-teal-300 mt-1 block truncate">
                {formatCurrency(stats.overdue.totalSavingsBalance)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Catatan Pemasukan Historis & Ringkasan Gabungan */}
      <div className="card p-4 bg-slate-900/70 border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <History className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span className="font-semibold text-white">Pemasukan Historis Keseluruhan (Aktif + Lunas + Tunggakan):</span>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span>
            Tunai Diterima: <strong className="text-emerald-400">{formatCurrency(stats.combined.totalPaidCash)}</strong>
          </span>
          <span className="text-slate-600">•</span>
          <span>
            Via Tabungan: <strong className="text-purple-400">{formatCurrency(stats.combined.totalPaidSavings)}</strong>
          </span>
          <span className="text-slate-600">•</span>
          <span>
            Total Saldo Tabungan Peminjam: <strong className="text-teal-400">{formatCurrency(stats.combined.totalSavingsBalance)}</strong>
          </span>
          <Link to="/reports" className="text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1">
            Audit di Laporan <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {/* Content Columns: Recent Payments & Recent Loans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Payments */}
        <div className="card p-5 bg-[#1e293b] border-slate-700/80">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-700">
            <h2 className="font-semibold text-sm flex items-center gap-2 text-white">
              <Clock className="w-4 h-4 text-emerald-400" /> Pembayaran Terbaru
            </h2>
            <Link to="/payments" className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1">
              Lihat Semua <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {recentPayments.length === 0 ? (
            <p className="text-xs py-8 text-center text-slate-500">Belum ada riwayat pembayaran</p>
          ) : (
            <div className="divide-y divide-slate-700/60">
              {recentPayments.map((p) => {
                const isSavings = p.is_savings_payment || p.payment_method === 'Tabungan';

                return (
                  <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-white">{p.borrower_name || 'Tanpa Nama'}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatDate(p.payment_date)} • {isSavings ? 'Tabungan Peminjam' : p.payment_method || 'Tunai'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`font-bold ${isSavings ? 'text-purple-400' : 'text-emerald-400'}`}>
                        +{formatCurrency(p.amount)}
                      </p>
                      <span className="text-[10px] text-slate-400 font-mono">{p.receipt_no}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Loans */}
        <div className="card p-5 bg-[#1e293b] border-slate-700/80">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-700">
            <h2 className="font-semibold text-sm flex items-center gap-2 text-white">
              <TrendingUp className="w-4 h-4 text-blue-400" /> Pinjaman Terbaru
            </h2>
            <Link to="/loans" className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1">
              Lihat Semua <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {recentLoans.length === 0 ? (
            <p className="text-xs py-8 text-center text-slate-500">Belum ada riwayat pinjaman</p>
          ) : (
            <div className="divide-y divide-slate-700/60">
              {recentLoans.map((l) => (
                <div key={l.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-white">{l.borrower_name || 'Tanpa Nama'}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {formatDate(l.loan_date)} • Bunga: {l.interest_rate !== undefined ? `${l.interest_rate}%` : '20%'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-white">{formatCurrency(l.total_due)}</p>
                    <span className={`badge ${l.status === 'lunas' ? 'badge-success' : 'badge-warning'} text-[10px]`}>
                      {l.status === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
