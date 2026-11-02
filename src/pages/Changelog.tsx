import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, Sparkles, Zap, Wrench, Calendar, 
  CheckCircle2, GitCommit, ChevronRight, ShieldCheck, Tag
} from 'lucide-react';
import { APP_CHANGELOG_HISTORY, CURRENT_APP_VERSION, ChangeCategory } from '../version';

export default function Changelog() {
  const navigate = useNavigate();
  const [filterType, setFilterType] = useState<'all' | ChangeCategory>('all');

  const renderBadge = (category: ChangeCategory) => {
    switch (category) {
      case 'feature':
        return (
          <span className="badge badge-success text-[10px] flex items-center gap-1 font-bold">
            <Sparkles className="w-3 h-3 text-emerald-400" /> Fitur Baru
          </span>
        );
      case 'improvement':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/40 flex items-center gap-1">
            <Zap className="w-3 h-3 text-blue-400" /> Improvement
          </span>
        );
      case 'fix':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
            <Wrench className="w-3 h-3 text-amber-400" /> Perbaikan
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
              <span>Catatan Pembaruan</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                What's New
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Riwayat perubahan fitur, peningkatan performa, dan pembaruan sistem aplikasi DanaNote
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Versi Saat Ini:</span>
          <span className="badge badge-success text-xs font-bold px-3 py-1">
            v{CURRENT_APP_VERSION}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setFilterType('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
            filterType === 'all'
              ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-950/40'
              : 'bg-slate-800/80 text-slate-400 hover:text-white'
          }`}
        >
          Semua Perubahan
        </button>
        <button
          onClick={() => setFilterType('feature')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
            filterType === 'feature'
              ? 'bg-emerald-600 text-white font-bold shadow-md shadow-emerald-950/40'
              : 'bg-slate-800/80 text-slate-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
          <span>Fitur Baru</span>
        </button>
        <button
          onClick={() => setFilterType('improvement')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
            filterType === 'improvement'
              ? 'bg-blue-600 text-white font-bold shadow-md shadow-blue-950/40'
              : 'bg-slate-800/80 text-slate-400 hover:text-white'
          }`}
        >
          <Zap className="w-3.5 h-3.5 text-blue-400" />
          <span>Improvement</span>
        </button>
        <button
          onClick={() => setFilterType('fix')}
          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
            filterType === 'fix'
              ? 'bg-amber-600 text-white font-bold shadow-md shadow-amber-950/40'
              : 'bg-slate-800/80 text-slate-400 hover:text-white'
          }`}
        >
          <Wrench className="w-3.5 h-3.5 text-amber-400" />
          <span>Perbaikan Bug</span>
        </button>
      </div>

      {/* Version Timeline */}
      <div className="space-y-6">
        {APP_CHANGELOG_HISTORY.map((ver) => {
          const isCurrent = ver.version === CURRENT_APP_VERSION;
          const filteredChanges = (ver.changes || []).filter(
            (c) => filterType === 'all' || c.type === filterType
          );

          if (filterType !== 'all' && filteredChanges.length === 0) {
            return null;
          }

          return (
            <div
              key={ver.version}
              className={`card p-5 space-y-4 transition-all ${
                isCurrent 
                  ? 'bg-gradient-to-br from-slate-900 via-[#1e293b] to-slate-900 border-emerald-500/50 shadow-lg shadow-emerald-950/20' 
                  : 'bg-[#1e293b] border-slate-700/80'
              }`}
            >
              {/* Version Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-700/60 pb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-md ${
                    isCurrent ? 'bg-emerald-600' : 'bg-slate-700'
                  }`}>
                    <GitCommit className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white">
                        Versi {ver.version}
                      </h2>
                      {isCurrent && (
                        <span className="badge badge-success text-[10px] font-bold">
                          Versi Aktif
                        </span>
                      )}
                    </div>
                    {ver.tagline && (
                      <p className="text-xs text-slate-300 mt-0.5 font-medium">
                        {ver.tagline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-400 sm:text-right">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>{ver.releaseDate}</span>
                </div>
              </div>

              {/* Changes List */}
              <div className="space-y-2.5">
                {filteredChanges.length > 0 ? (
                  filteredChanges.map((change, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">
                          {change.title}
                        </span>
                        {renderBadge(change.type)}
                      </div>
                      {change.description && (
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {change.description}
                        </p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 italic">
                    Tidak ada perubahan dalam kategori yang dipilih pada versi ini.
                  </p>
                )}
              </div>

              {/* Detailed Release Notes */}
              {ver.changelog && ver.changelog.length > 0 && filterType === 'all' && (
                <div className="pt-2 border-t border-slate-800 space-y-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                    Rincian Pembaruan:
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ver.changelog.map((section, sIdx) => (
                      <div key={sIdx} className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/80 space-y-1.5">
                        <h4 className="text-xs font-semibold text-emerald-400">
                          {section.title}
                        </h4>
                        <ul className="space-y-1 text-[11px] text-slate-400 pl-2">
                          {section.items.map((item, iIdx) => (
                            <li key={iIdx} className="flex items-start gap-1.5">
                              <span className="w-1 h-1 rounded-full bg-slate-500 mt-1.5 flex-shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Safety Notice */}
      <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/40 flex items-start gap-3 text-xs text-emerald-300">
        <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
        <div>
          <strong className="block font-semibold text-white">Integritas Data Dijamin</strong>
          <span className="text-slate-300 text-[11px]">
            Setiap pembaruan aplikasi dirancang tanpa mereset data Anda. Seluruh catatan peminjam, pinjaman, tabungan, dan kuitansi pembayaran tetap aman tersimpan di IndexedDB dan LocalStorage.
          </span>
        </div>
      </div>
    </div>
  );
}

