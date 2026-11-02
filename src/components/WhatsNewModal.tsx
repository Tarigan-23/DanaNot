import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Sparkles, CheckCircle2, ArrowRight, X, 
  Zap, Wrench, Bug, History, ChevronRight
} from 'lucide-react';
import { CURRENT_APP_VERSION, CURRENT_RELEASE_DATE, APP_CHANGELOG_HISTORY, ChangeCategory } from '../version';
import { getLastSeenChangelogVersion, setLastSeenChangelogVersion } from '../services/storage';

interface WhatsNewModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  forceOpen?: boolean;
}

export default function WhatsNewModal({ isOpen: explicitIsOpen, onClose: explicitOnClose, forceOpen = false }: WhatsNewModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  // Find latest release data
  const latestRelease = APP_CHANGELOG_HISTORY.find((v) => v.version === CURRENT_APP_VERSION) || APP_CHANGELOG_HISTORY[0];

  useEffect(() => {
    if (forceOpen || explicitIsOpen !== undefined) {
      setIsOpen(!!explicitIsOpen || forceOpen);
      return;
    }

    // Check if user has already seen this version's changelog
    const lastSeen = getLastSeenChangelogVersion();
    if (lastSeen !== CURRENT_APP_VERSION) {
      setIsOpen(true);
    }
  }, [explicitIsOpen, forceOpen]);

  const handleClose = () => {
    setLastSeenChangelogVersion(CURRENT_APP_VERSION);
    setIsOpen(false);
    if (explicitOnClose) explicitOnClose();
  };

  const handleViewAllLogs = () => {
    handleClose();
    navigate('/changelog');
  };

  if (!isOpen) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="w-full max-w-lg bg-[#111827] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-100 max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative p-5 bg-gradient-to-br from-emerald-950/80 via-slate-900 to-[#111827] border-b border-slate-800">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-950/60 flex-shrink-0">
                <Sparkles className="w-6 h-6 text-white animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-md border border-emerald-800/60">
                    What's New
                  </span>
                  <span className="text-xs text-slate-400">
                    {latestRelease.releaseDate}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-white mt-1">
                  DanaNote v{latestRelease.version} Telah Hadir!
                </h2>
              </div>
            </div>
            <button
              onClick={handleClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800/80 transition-colors"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {latestRelease.tagline && (
            <p className="text-xs text-emerald-300/90 mt-2 font-medium">
              ✨ {latestRelease.tagline}
            </p>
          )}
        </div>

        {/* Change Highlights List */}
        <div className="p-5 overflow-y-auto space-y-3.5 flex-1">
          <p className="text-xs text-slate-300">
            Berikut adalah pembaruan dan peningkatan yang telah diimplementasikan pada versi ini:
          </p>

          <div className="space-y-2.5">
            {latestRelease.changes && latestRelease.changes.length > 0 ? (
              latestRelease.changes.map((item, idx) => (
                <div 
                  key={idx}
                  className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">
                      {item.title}
                    </span>
                    {renderBadge(item.type)}
                  </div>
                  {item.description && (
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
              ))
            ) : (
              latestRelease.changelog.map((sec, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
                  <span className="text-xs font-bold text-emerald-400">{sec.title}</span>
                  <ul className="space-y-1 text-slate-400 text-xs">
                    {sec.items.map((it, j) => (
                      <li key={j} className="flex items-start gap-1.5">
                        <span className="text-emerald-400 mt-0.5">•</span>
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-900/90 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <button
            onClick={handleViewAllLogs}
            className="w-full sm:w-auto text-xs text-slate-400 hover:text-emerald-400 transition-colors flex items-center justify-center gap-1.5 py-1 px-2"
          >
            <History className="w-3.5 h-3.5" />
            <span>Lihat Semua Riwayat Versi</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          
          <button
            onClick={handleClose}
            className="btn-primary w-full sm:w-auto text-xs px-5 py-2 flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/40"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Mengerti & Lanjutkan</span>
          </button>
        </div>
      </div>
    </div>
  );
}

