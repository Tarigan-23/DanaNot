import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, Users, FileText, CreditCard, BarChart3, 
  Menu, X, Wallet, Settings, Download, Wifi, WifiOff, AlertTriangle
} from 'lucide-react';
import { subscribePWAInstall } from '../services/pwa';
import { subscribeUpdate, getUpdateState, UpdateState } from '../services/updateService';
import { getOverdueBorrowers, subscribeDataChanges } from '../services/storage';
import PWAInstallModal from './PWAInstallModal';
import UpdateModal from './UpdateModal';
import AboutAppModal from './AboutAppModal';
import WhatsNewModal from './WhatsNewModal';
import { CURRENT_APP_VERSION } from '../version';

interface LayoutProps {
  children: React.ReactNode;
}

const sidebarNavItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/borrowers', label: 'Peminjam', icon: Users },
  { path: '/overdue', label: 'Tunggakan 3 Bulan', icon: AlertTriangle },
  { path: '/loans', label: 'Pinjaman', icon: FileText },
  { path: '/payments', label: 'Pembayaran', icon: CreditCard },
  { path: '/reports', label: 'Laporan', icon: BarChart3 },
  { path: '/settings', label: 'Pengaturan', icon: Settings },
];

const bottomNavItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/borrowers', label: 'Peminjam', icon: Users },
  { path: '/loans', label: 'Pinjaman', icon: FileText },
  { path: '/payments', label: 'Pembayaran', icon: CreditCard },
  { path: '/reports', label: 'Laporan', icon: BarChart3 },
];

export default function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [canInstall, setCanInstall] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>(getUpdateState());
  const [overdueCount, setOverdueCount] = useState<number>(() => getOverdueBorrowers().length);
  const location = useLocation();

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubPWA = subscribePWAInstall((can) => setCanInstall(can));
    const unsubUpdate = subscribeUpdate((state) => setUpdateState(state));
    const unsubData = subscribeDataChanges(() => setOverdueCount(getOverdueBorrowers().length));

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      unsubPWA();
      unsubUpdate();
      unsubData();
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#0b0f19] text-[#f8fafc]">
      {/* Sidebar Desktop */}
      <aside className="sidebar hidden lg:flex flex-col w-64 fixed h-full z-30 shadow-lg">
        {/* Brand Header */}
        <div className="p-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center shadow-md shadow-emerald-950/50">
              <Wallet className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-emerald-400 tracking-tight">DanaNote</h1>
              <p className="text-[11px] text-slate-400">Pencatatan Pinjaman</p>
            </div>
          </div>
        </div>

        {/* Network & Offline Status Banner */}
        <div className="px-4 py-2 bg-slate-900/60 border-b border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400 font-medium">Status App:</span>
          {isOnline ? (
            <span className="flex items-center gap-1 text-emerald-400 font-semibold">
              <Wifi className="w-3.5 h-3.5" /> Online
            </span>
          ) : (
            <span className="flex items-center gap-1 text-amber-400 font-semibold" title="Tersimpan lokal di IndexedDB">
              <WifiOff className="w-3.5 h-3.5" /> Offline (IDB)
            </span>
          )}
        </div>
        
        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {sidebarNavItems.map((item) => {
            const isActive = location.pathname === item.path;
            const isOverdue = item.path === '/overdue';
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? isOverdue
                      ? 'bg-red-600 text-white font-semibold shadow-md shadow-red-950/40'
                      : 'bg-emerald-600 text-white font-semibold shadow-md shadow-emerald-950/40'
                    : isOverdue && overdueCount > 0
                    ? 'text-red-300 hover:bg-red-950/40 hover:text-red-200'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </span>
                {isOverdue && overdueCount > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-red-500/20 text-red-300 border border-red-500/40'
                    }`}
                  >
                    {overdueCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* PWA Install Button & Version Footer */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          {updateState.hasUpdate && (
            <button
              onClick={() => setShowAboutModal(true)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 transition-all animate-pulse"
            >
              <span>Update Tersedia!</span>
              <span className="badge badge-success text-[10px]">v{updateState.latestVersion}</span>
            </button>
          )}

          <button
            onClick={() => setShowInstallModal(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-700/60 transition-all"
          >
            <Download className="w-3.5 h-3.5" /> Pasang di Windows / HP
          </button>
          
          <button
            onClick={() => setShowAboutModal(true)}
            className="w-full text-center text-[11px] text-slate-400 hover:text-emerald-400 pt-1 transition-colors flex items-center justify-center gap-1.5"
          >
            <span>DanaNote v{CURRENT_APP_VERSION}</span>
            <span className="text-slate-600">•</span>
            <span>Tentang Aplikasi</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <aside className="sidebar absolute left-0 top-0 h-full w-72 flex flex-col shadow-2xl animate-in slide-in-from-left duration-200 bg-[#090d16] border-r border-slate-800">
            <div className="p-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shadow-xs">
                  <Wallet className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h1 className="text-base font-bold text-emerald-400">DanaNote</h1>
                  <p className="text-[10px] text-slate-400">Pencatatan Pinjaman Uang</p>
                </div>
              </div>
              <button onClick={() => setSidebarOpen(false)} className="p-1 rounded-lg hover:bg-slate-800 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
              {sidebarNavItems.map((item) => {
                const isActive = location.pathname === item.path;
                const isOverdue = item.path === '/overdue';
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive
                        ? isOverdue
                          ? 'bg-red-600 text-white font-semibold'
                          : 'bg-emerald-600 text-white font-semibold'
                        : isOverdue && overdueCount > 0
                        ? 'text-red-300 hover:bg-red-950/40 hover:text-red-200'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {isOverdue && overdueCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isActive ? 'bg-white/20 text-white' : 'bg-red-500/20 text-red-300 border border-red-500/40'
                        }`}
                      >
                        {overdueCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-800 space-y-2">
              {updateState.hasUpdate && (
                <button
                  onClick={() => { setShowAboutModal(true); setSidebarOpen(false); }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                >
                  <span>Update Tersedia!</span>
                  <span className="badge badge-success text-[10px]">v{updateState.latestVersion}</span>
                </button>
              )}
              <button
                onClick={() => { setShowInstallModal(true); setSidebarOpen(false); }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-800/80 text-slate-300 border border-slate-700/60"
              >
                <Download className="w-3.5 h-3.5" /> Pasang Aplikasi (PWA)
              </button>
              <button
                onClick={() => { setShowAboutModal(true); setSidebarOpen(false); }}
                className="w-full text-center text-[11px] text-slate-400 hover:text-emerald-400 pt-1 flex items-center justify-center gap-1.5"
              >
                <span>DanaNote v{CURRENT_APP_VERSION}</span>
                <span className="text-slate-600">•</span>
                <span>Tentang Aplikasi</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:ml-64 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Mobile Sticky Header */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 border-b border-slate-800 backdrop-blur-md bg-[#090d16]/90">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-emerald-500" />
              <span className="font-bold text-base text-emerald-400">DanaNote</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!isOnline && (
              <span className="badge badge-warning text-[10px] flex items-center gap-1">
                <WifiOff className="w-3 h-3" /> Offline
              </span>
            )}
            <button
              onClick={() => setShowInstallModal(true)}
              className="p-1.5 rounded-lg text-emerald-400 hover:bg-emerald-950/40"
              title="Pasang Aplikasi"
            >
              <Download className="w-4 h-4" />
            </button>
            <Link
              to="/settings"
              className={`p-1.5 rounded-lg transition-colors flex items-center justify-center ${
                location.pathname === '/settings'
                  ? 'bg-emerald-600/30 text-emerald-400 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Setelan / Pengaturan"
            >
              <Settings className="w-4 h-4" />
            </Link>
          </div>
        </header>

        {/* Page Container */}
        <div className="p-4 md:p-6 lg:p-8 max-w-7xl mx-auto w-full flex-1">
          {children}
        </div>

        {/* Mobile Bottom Navigation Bar (5 Items: Dashboard, Peminjam, Pinjaman, Pembayaran, Laporan) */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#090d16]/95 backdrop-blur-md border-t border-slate-800 flex justify-around py-1.5 px-2 shadow-2xl">
          {bottomNavItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex flex-col items-center justify-center flex-1 py-1 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-emerald-400 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                <item.icon className={`w-4 h-4 mb-0.5 ${isActive ? 'scale-110' : ''}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </main>

      {/* Global PWA Install Modal */}
      <PWAInstallModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
      />

      {/* Global About App & Manual Update Check Modal */}
      <AboutAppModal
        isOpen={showAboutModal}
        onClose={() => setShowAboutModal(false)}
        updateState={updateState}
      />

      {/* Modern Update Notification Modal */}
      <UpdateModal
        updateState={updateState}
      />

      {/* Automatic What's New & Version Changelog Modal */}
      <WhatsNewModal />
    </div>
  );
}
