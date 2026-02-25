import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth-context';
import { api } from '../../api';
import {
  Eye,
  MessageSquare,
  Search,
  Lightbulb,
  BarChart3,
  Sparkles,
  Menu,
  X,
  Zap,
  LogOut,
  ChevronDown,
  RefreshCw,
  Plus,
  Check,
  Globe,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  Link2,
  Bot,
} from 'lucide-react';
import clsx from 'clsx';
import AddDomainModal from '../../components/AddDomainModal';

interface Workspace {
  id: string;
  name: string;
  domain: string;
  faviconUrl: string;
}

const navItems = [
  { label: 'Overview', icon: Eye, href: '/dashboard/visibility' },
  { label: 'Mentions', icon: MessageSquare, href: '/dashboard/mentions' },
  { label: 'Prompts', icon: Search, href: '/dashboard/prompts' },
  { label: 'Research', icon: Lightbulb, href: '/dashboard/research' },
  { label: 'Search Data', icon: BarChart3, href: '/dashboard/traffic' },
  { label: 'AI Traffic', icon: Bot, href: '/dashboard/ai-traffic' },
  { label: 'AI Overviews', icon: Sparkles, href: '/dashboard/ai-overviews' },
  { label: 'Integrations', icon: Link2, href: '/dashboard/integrations' },
];

const SCAN_TIPS = [
  'Querying AI engines for your brand mentions...',
  'Analyzing competitor visibility across platforms...',
  'Evaluating sentiment in AI responses...',
  'Mapping your position in AI-generated answers...',
  'Scanning multiple AI models for brand presence...',
  'Comparing rankings across different queries...',
  'Identifying content gaps and opportunities...',
  'Computing your visibility score...',
];

export default function DashboardLayout() {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Scan progress state
  const [scanning, setScanning] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<'idle' | 'running' | 'completed' | 'failed'>('idle');
  const [scanElapsed, setScanElapsed] = useState(0);
  const [scanTip, setScanTip] = useState(0);
  const [showScanComplete, setShowScanComplete] = useState(false);
  const scanTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  // Workspace state
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [showWorkspaceDropdown, setShowWorkspaceDropdown] = useState(false);
  const [showAddDomainModal, setShowAddDomainModal] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  useEffect(() => {
    fetchWorkspaces();
    checkForRunningScan();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowWorkspaceDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (scanTimerRef.current) clearInterval(scanTimerRef.current);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // Rotate scan tips
  useEffect(() => {
    if (scanStatus !== 'running') return;
    const tipInterval = setInterval(() => {
      setScanTip((prev) => (prev + 1) % SCAN_TIPS.length);
    }, 5000);
    return () => clearInterval(tipInterval);
  }, [scanStatus]);

  const checkForRunningScan = async () => {
    try {
      const res = await api.fetch('/api/scan/latest-running');
      if (res.ok) {
        const data = await res.json();
        if (data.scanId) {
          setScanId(data.scanId);
          setScanStatus('running');
          setScanning(true);
          const elapsed = Math.floor((Date.now() - new Date(data.createdAt).getTime()) / 1000);
          setScanElapsed(elapsed);
          startScanTracking(data.scanId, elapsed);
        }
      }
    } catch {}
  };

  const startScanTracking = useCallback((id: string, initialElapsed = 0) => {
    let elapsed = initialElapsed;

    if (scanTimerRef.current) clearInterval(scanTimerRef.current);
    if (pollRef.current) clearInterval(pollRef.current);

    scanTimerRef.current = setInterval(() => {
      elapsed++;
      setScanElapsed(elapsed);
    }, 1000);

    pollRef.current = setInterval(async () => {
      try {
        const res = await api.fetch(`/api/scan/status?scanId=${id}`);
        if (res.ok) {
          const data = await res.json();
          if (data.report?.status === 'completed') {
            if (scanTimerRef.current) clearInterval(scanTimerRef.current);
            if (pollRef.current) clearInterval(pollRef.current);
            setScanStatus('completed');
            setShowScanComplete(true);
            setScanning(false);
            setTimeout(() => {
              window.location.reload();
            }, 2000);
          } else if (data.report?.status === 'failed') {
            if (scanTimerRef.current) clearInterval(scanTimerRef.current);
            if (pollRef.current) clearInterval(pollRef.current);
            setScanStatus('failed');
            setScanning(false);
            setTimeout(() => {
              setScanStatus('idle');
              setScanId(null);
            }, 5000);
          }
        }
      } catch {}
    }, 5000);
  }, []);

  const fetchWorkspaces = async () => {
    try {
      const res = await api.fetch('/api/workspace/list');
      if (res.ok) {
        const data = await res.json();
        setWorkspaces(data.workspaces);
        setActiveWorkspaceId(data.activeWorkspaceId);
        if (data.workspaces.length === 0) setShowAddDomainModal(true);
      }
    } catch {}
  };

  const switchWorkspace = async (workspaceId: string) => {
    setShowWorkspaceDropdown(false);
    if (workspaceId === activeWorkspaceId) return;

    try {
      const res = await api.fetch('/api/workspace/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      if (res.ok) {
        setActiveWorkspaceId(workspaceId);
        window.location.reload();
      }
    } catch {}
  };

  const handleNewScan = async () => {
    if (scanning) return;
    setScanning(true);
    setScanStatus('running');
    setScanElapsed(0);
    setScanTip(0);

    try {
      const res = await api.fetch('/api/scan/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRefresh: true }),
      });
      const data = await res.json();

      if (res.ok && data.scanId) {
        setScanId(data.scanId);
        startScanTracking(data.scanId);
      } else {
        setScanStatus('failed');
        setScanning(false);
        setTimeout(() => {
          setScanStatus('idle');
        }, 3000);
      }
    } catch {
      setScanStatus('failed');
      setScanning(false);
      setTimeout(() => {
        setScanStatus('idle');
      }, 3000);
    }
  };

  const formatElapsed = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  return (
    <div className="min-h-screen bg-[var(--clay-50)] flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          'fixed lg:sticky lg:top-0 inset-y-0 left-0 z-50 w-64 h-screen bg-white border-r border-[var(--clay-200)] flex flex-col transition-transform lg:translate-x-0 overflow-hidden',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Workspace Switcher */}
        <div className="relative px-3 h-[61px] flex items-center border-b border-[var(--clay-200)]" ref={dropdownRef}>
          <button
            onClick={() => {
              setShowWorkspaceDropdown(!showWorkspaceDropdown);
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--clay-50)] transition-colors"
          >
            {activeWorkspace ? (
              <>
                <img
                  src={activeWorkspace.faviconUrl}
                  alt=""
                  className="w-7 h-7 rounded-lg bg-[var(--clay-100)]"
                  onError={(e) => {
                    (e.target as HTMLImageElement).style.display = 'none';
                    (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                  }}
                />
                <div className="hidden w-7 h-7 rounded-lg bg-[var(--clay-200)] flex items-center justify-center">
                  <Globe className="w-4 h-4 text-[var(--clay-500)]" />
                </div>
                <div className="flex-1 text-left min-w-0">
                  <div className="text-sm font-semibold text-[var(--clay-900)] truncate">
                    {activeWorkspace.name}
                  </div>
                  <div className="text-[10px] text-[var(--clay-400)] truncate">
                    {activeWorkspace.domain}
                  </div>
                </div>
                <ChevronDown className={clsx('w-4 h-4 text-[var(--clay-400)] transition-transform', showWorkspaceDropdown && 'rotate-180')} />
              </>
            ) : (
              <>
                <div className="w-7 h-7 rounded-lg bg-[var(--clay-600)] flex items-center justify-center">
                  <Zap className="w-4 h-4 text-white" />
                </div>
                <span className="text-sm font-semibold text-[var(--clay-900)]">LLM Tracker</span>
                <ChevronDown className="w-4 h-4 text-[var(--clay-400)]" />
              </>
            )}
          </button>

          {/* Workspace Dropdown */}
          {showWorkspaceDropdown && (
            <div className="absolute left-3 right-3 top-full mt-1 bg-white border border-[var(--clay-200)] rounded-xl shadow-lg z-50 overflow-hidden">
              <div className="py-1.5">
                <div className="px-3 py-1.5 text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider">
                  Your Domains
                </div>
                {workspaces.map((ws) => (
                  <button
                    key={ws.id}
                    onClick={() => switchWorkspace(ws.id)}
                    className="w-full flex items-center gap-3 px-3 py-2 hover:bg-[var(--clay-50)] transition-colors"
                  >
                    <img
                      src={ws.faviconUrl}
                      alt=""
                      className="w-5 h-5 rounded bg-[var(--clay-100)]"
                    />
                    <span className="flex-1 text-left text-sm text-[var(--clay-700)] truncate">
                      {ws.domain}
                    </span>
                    {ws.id === activeWorkspaceId && (
                      <Check className="w-4 h-4 text-green-600" />
                    )}
                  </button>
                ))}
              </div>

              <div className="border-t border-[var(--clay-100)]">
                <button
                  onClick={() => {
                    setShowWorkspaceDropdown(false);
                    setShowAddDomainModal(true);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-[var(--clay-50)] transition-colors text-[var(--clay-600)]"
                >
                  <Plus className="w-4 h-4" />
                  <span className="text-sm font-medium">Add new domain</span>
                </button>
              </div>
            </div>
          )}
        </div>


        <nav className="flex-1 px-3 py-4 space-y-1">
          <div className="text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider px-3 mb-3">
            Analytics
          </div>
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <button
                key={item.href}
                onClick={() => {
                  navigate(item.href);
                  setSidebarOpen(false);
                }}
                className={clsx(
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-[var(--clay-100)] text-[var(--clay-800)]'
                    : 'text-[var(--clay-600)] hover:bg-[var(--clay-50)] hover:text-[var(--clay-800)]'
                )}
              >
                <item.icon className="w-4.5 h-4.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* User section */}
        <div className="p-4 border-t border-[var(--clay-200)]">
          <div className="flex items-center gap-3 mb-3">
            {user?.image ? (
              <img
                src={user.image}
                alt=""
                className="w-8 h-8 rounded-full"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[var(--clay-200)]" />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-[var(--clay-800)] truncate">
                {user?.name || 'User'}
              </div>
              <div className="text-xs text-[var(--clay-500)] truncate">
                {user?.email}
              </div>
            </div>
          </div>
          <button
            onClick={() => signOut()}
            className="w-full flex items-center gap-2 text-sm text-[var(--clay-500)] hover:text-[var(--clay-700)] px-1 py-1.5"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="bg-white border-b border-[var(--clay-200)] px-4 lg:px-6 h-[61px] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-[var(--clay-600)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[var(--clay-500)]">
              {navItems.find((n) => pathname === n.href)?.label || 'Dashboard'}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleNewScan}
              disabled={scanning}
              className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)] transition-colors disabled:opacity-50"
            >
              <RefreshCw className={clsx('w-4 h-4', scanning && 'animate-spin')} />
              {scanning ? 'Scanning...' : 'New Scan'}
            </button>
          </div>
        </header>

        {/* Scan Progress Banner */}
        {scanStatus === 'running' && (
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 px-4 lg:px-6 py-3">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Loader2 className="w-5 h-5 text-amber-600 animate-spin" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-amber-800">Scan in progress</span>
                    <span className="text-xs text-amber-600 bg-amber-100 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatElapsed(scanElapsed)}
                    </span>
                  </div>
                  <p className="text-xs text-amber-600 mt-0.5 transition-opacity duration-500">
                    {SCAN_TIPS[scanTip]}
                  </p>
                </div>
              </div>
              <div className="flex-1" />
              <div className="hidden sm:flex items-center gap-3 text-xs text-amber-600">
                <span>Usually takes 3-8 minutes</span>
                <div className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"
                      style={{ animationDelay: `${i * 0.3}s` }}
                    />
                  ))}
                </div>
              </div>
            </div>
            {/* Progress bar - indeterminate shimmer */}
            <div className="mt-2 h-1 bg-amber-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full animate-pulse"
                style={{
                  width: '100%',
                  background: 'linear-gradient(90deg, transparent, #f59e0b, transparent)',
                  animation: 'shimmer 2s infinite',
                }}
              />
              <style>{`@keyframes shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }`}</style>
            </div>
          </div>
        )}

        {/* Scan Complete Banner */}
        {scanStatus === 'completed' && showScanComplete && (
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-b border-green-200 px-4 lg:px-6 py-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600" />
              <div>
                <span className="text-sm font-medium text-green-800">Scan completed successfully!</span>
                <p className="text-xs text-green-600 mt-0.5">
                  Refreshing data in a moment...
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Scan Failed Banner */}
        {scanStatus === 'failed' && (
          <div className="bg-gradient-to-r from-red-50 to-rose-50 border-b border-red-200 px-4 lg:px-6 py-3">
            <div className="flex items-center gap-3">
              <XCircle className="w-5 h-5 text-red-500" />
              <div>
                <span className="text-sm font-medium text-red-800">Scan failed</span>
                <p className="text-xs text-red-600 mt-0.5">
                  Something went wrong. Please try again.
                </p>
              </div>
              <div className="flex-1" />
              <button
                onClick={() => { setScanStatus('idle'); setScanId(null); }}
                className="text-xs text-red-600 hover:text-red-800 underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto"><Outlet /></main>
      </div>

      {/* Add Domain Modal */}
      <AddDomainModal
        open={showAddDomainModal}
        onClose={() => setShowAddDomainModal(false)}
        onCreated={(workspace) => {
          setWorkspaces((prev) => [...prev, { ...workspace, faviconUrl: `https://www.google.com/s2/favicons?domain=${workspace.domain}&sz=64` }]);
          setActiveWorkspaceId(workspace.id);
          setShowAddDomainModal(false);
          window.location.reload();
        }}
      />
    </div>
  );
}
