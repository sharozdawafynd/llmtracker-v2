import { useState, useEffect, useRef } from 'react';
import {
  BarChart3,
  Link2,
  CheckCircle2,
  Loader2,
  MousePointerClick,
  Eye,
  ArrowUpRight,
  TrendingUp,
  Users,
  Clock,
  Calendar,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Globe,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { api } from '../../api';

// ─── Types ───────────────────────────────────────────────────────────

interface GscData {
  siteUrl: string;
  totals: { clicks: number; impressions: number; avgPosition: number; avgCtr: number };
  daily: Array<{ date: string; clicks: number; impressions: number; ctr: number; position: number }>;
  topQueries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
  topPages: Array<{ page: string; clicks: number; impressions: number; ctr: number; position: number }>;
}

interface Ga4Data {
  totals: { users: number; sessions: number; pageViews: number; avgBounceRate: number };
  daily: Array<{ date: string; users: number; sessions: number; pageViews: number }>;
  sources: Array<{ channel: string; users: number; sessions: number }>;
  topPages: Array<{ page: string; pageViews: number; users: number }>;
}

interface ApiError {
  error: string;
  message?: string;
  availableSites?: string[];
  availableProperties?: string[];
  expectedDomain?: string;
}

// ─── Constants ───────────────────────────────────────────────────────

const DATE_RANGES = [
  { label: '7 days', value: '7' },
  { label: '14 days', value: '14' },
  { label: '28 days', value: '28' },
  { label: '90 days', value: '90' },
];

// ─── Helpers ─────────────────────────────────────────────────────────

function formatNumber(n: number) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDate(d: any) {
  const date = new Date(d);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── Calendar Component ──────────────────────────────────────────────

function DatePickerCalendar({
  calMonth, calYear, customStartDate, customEndDate, onSelectDate, onPrevMonth, onNextMonth,
}: {
  calMonth: number; calYear: number; customStartDate: string; customEndDate: string;
  onSelectDate: (d: string) => void; onPrevMonth: () => void; onNextMonth: () => void;
}) {
  const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const today = new Date().toISOString().split('T')[0];

  const buildMonth = (month: number, year: number) => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weeks: Array<Array<{ day: number; dateStr: string } | null>> = [];
    let week: Array<{ day: number; dateStr: string } | null> = Array(firstDay).fill(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      week.push({ day: d, dateStr });
      if (week.length === 7) { weeks.push(week); week = []; }
    }
    if (week.length > 0) { while (week.length < 7) week.push(null); weeks.push(week); }
    return weeks;
  };

  const nextMonth = calMonth === 11 ? 0 : calMonth + 1;
  const nextYear = calMonth === 11 ? calYear + 1 : calYear;

  const renderMonth = (month: number, year: number) => {
    const weeks = buildMonth(month, year);
    return (
      <div>
        <div className="text-sm font-semibold text-[var(--clay-800)] text-center mb-3">
          {MONTHS[month]} {year}
        </div>
        <div className="grid grid-cols-7 gap-0">
          {DAYS.map((d) => (
            <div key={d} className="text-center text-xs font-medium text-[var(--clay-400)] py-1">{d}</div>
          ))}
          {weeks.flat().map((cell, i) => {
            if (!cell) return <div key={`e-${i}`} className="py-1.5" />;
            const isFuture = cell.dateStr > today;
            const isStart = cell.dateStr === customStartDate;
            const isEnd = cell.dateStr === customEndDate;
            const isInRange = customStartDate && customEndDate && cell.dateStr > customStartDate && cell.dateStr < customEndDate;
            return (
              <button
                key={cell.dateStr}
                disabled={isFuture}
                onClick={() => onSelectDate(cell.dateStr)}
                className={`py-1.5 text-sm rounded-full transition-colors relative ${
                  isStart || isEnd
                    ? 'bg-[var(--clay-800)] text-white font-semibold'
                    : isInRange
                    ? 'bg-[var(--clay-100)] text-[var(--clay-800)]'
                    : isFuture
                    ? 'text-[var(--clay-300)] cursor-not-allowed'
                    : 'text-[var(--clay-700)] hover:bg-[var(--clay-100)]'
                }`}
              >
                {cell.day}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <div className="w-8" />
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <button onClick={onPrevMonth} className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[var(--clay-100)] transition-colors">
            <ChevronLeft className="w-4 h-4 text-[var(--clay-500)]" />
          </button>
          <button onClick={onNextMonth} className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[var(--clay-100)] transition-colors">
            <ChevronRight className="w-4 h-4 text-[var(--clay-500)]" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6">
        {renderMonth(calMonth, calYear)}
        {renderMonth(nextMonth, nextYear)}
      </div>
    </div>
  );
}

// ─── Component ───────────────────────────────────────────────────────

export default function SearchDataPage() {
  // Connection state
  const [gscConnected, setGscConnected] = useState(false);
  const [gaConnected, setGaConnected] = useState(false);
  const [bingConnected, setBingConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  // Data state
  const [gscData, setGscData] = useState<GscData | null>(null);
  const [ga4Data, setGa4Data] = useState<Ga4Data | null>(null);
  const [bingData, setBingData] = useState<GscData | null>(null);

  // Loading state
  const [gscLoading, setGscLoading] = useState(false);
  const [ga4Loading, setGa4Loading] = useState(false);
  const [bingLoading, setBingLoading] = useState(false);

  // Error state
  const [ga4Error, setGa4Error] = useState<ApiError | null>(null);
  const [gscError, setGscError] = useState<ApiError | null>(null);
  const [bingError, setBingError] = useState<ApiError | null>(null);

  // UI state
  const [activeTab, setActiveTab] = useState<'gsc' | 'ga4' | 'bing'>('gsc');
  const [dateRange, setDateRange] = useState('28');

  // Custom date picker state
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [pickingStart, setPickingStart] = useState(true);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());

  const datePickerRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) {
        setShowDatePicker(false);
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  // Initial load
  useEffect(() => {
    api.fetch('/api/integrations/status')
      .then((res) => res.json())
      .then((data) => {
        setGscConnected(data.gsc);
        setGaConnected(data.ga4);
        setBingConnected(data.bing || false);
        if (data.gsc) fetchGscData('28');
        if (data.bing) fetchBingData('28');
        if (data.ga4) fetchGa4Data('28');
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // ─── Data fetching ─────────────────────────────────────────────────

  const buildDateParams = (daysOrCustom: string) => {
    if (daysOrCustom === 'custom' && customStartDate && customEndDate) {
      return `startDate=${customStartDate}&endDate=${customEndDate}`;
    }
    return `days=${daysOrCustom}`;
  };

  const handleDateRangeChange = (range: string) => {
    setDateRange(range);
    setShowDatePicker(false);
    if (activeTab === 'gsc' && gscConnected) fetchGscData(range);
    if (activeTab === 'bing' && bingConnected) fetchBingData(range);
    if (activeTab === 'ga4' && gaConnected) fetchGa4Data(range);
  };

  const handleCustomDateApply = () => {
    if (!customStartDate || !customEndDate) return;
    setDateRange('custom');
    setShowDatePicker(false);
    if (activeTab === 'gsc' && gscConnected) fetchGscData('custom');
    if (activeTab === 'bing' && bingConnected) fetchBingData('custom');
    if (activeTab === 'ga4' && gaConnected) fetchGa4Data('custom');
  };

  const handleCustomDateClear = () => {
    setCustomStartDate('');
    setCustomEndDate('');
    setPickingStart(true);
  };

  const fetchGscData = async (days: string) => {
    setGscLoading(true);
    setGscError(null);
    try {
      const res = await api.fetch(`/api/integrations/gsc/data?${buildDateParams(days)}`);
      if (res.ok) setGscData(await res.json());
      else setGscError(await res.json().catch(() => ({ error: 'Unknown error' })));
    } catch {
      setGscError({ error: 'network', message: 'Network error' });
    } finally {
      setGscLoading(false);
    }
  };

  const fetchGa4Data = async (days: string) => {
    setGa4Loading(true);
    setGa4Error(null);
    try {
      const res = await api.fetch(`/api/integrations/ga4/data?${buildDateParams(days)}`);
      if (res.ok) setGa4Data(await res.json());
      else setGa4Error(await res.json().catch(() => ({ error: 'Unknown error' })));
    } catch {
      setGa4Error({ error: 'network', message: 'Network error' });
    } finally {
      setGa4Loading(false);
    }
  };

  const fetchBingData = async (days: string) => {
    setBingLoading(true);
    setBingError(null);
    try {
      const res = await api.fetch(`/api/integrations/bing/data?${buildDateParams(days)}`);
      if (res.ok) {
        setBingData(await res.json());
      } else {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }));
        setBingError(err);
      }
    } catch {
      setBingError({ error: 'network', message: 'Network error' });
    } finally {
      setBingLoading(false);
    }
  };

  const handleConnect = async (type: 'gsc' | 'ga4' | 'bing') => {
    try {
      const res = await api.fetch(`/api/integrations/connect?type=${type}`);
      const data = await res.json();
      if (data.url) window.location.href = data.url;
    } catch {};
  };

  const handleTabChange = (tab: 'gsc' | 'ga4' | 'bing') => {
    setActiveTab(tab);
    if (tab === 'gsc' && gscConnected && !gscData && !gscError) fetchGscData(dateRange);
    if (tab === 'bing' && bingConnected && !bingData && !bingError) fetchBingData(dateRange);
    if (tab === 'ga4' && gaConnected && !ga4Data && !ga4Error) fetchGa4Data(dateRange);
  };

  // ─── Render helpers ────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" />
      </div>
    );
  }

  const renderError = (error: ApiError, type: 'gsc' | 'ga4' | 'bing') => (
    <div className="bg-white rounded-xl p-8 border border-[var(--clay-200)] text-center">
      <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
      <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-2">
        {error.error === 'domain_not_found' ? 'Domain Not Found' : error.error === 'api_not_enabled' ? 'API Not Enabled' : 'Error'}
      </h3>
      <button
        onClick={() => handleConnect(type)}
        className="inline-flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)] transition-colors mb-4"
      >
        <Link2 className="w-4 h-4" />
        {error.error === 'domain_not_found' ? 'Connect with different account' : 'Reconnect'}
      </button>
      <p className="text-sm text-[var(--clay-500)] max-w-lg mx-auto mb-4">
        {error.message || 'Something went wrong. Please try reconnecting.'}
      </p>
      {error.availableProperties && error.availableProperties.length > 0 && (
        <div className="mb-4 text-left max-w-sm mx-auto">
          <p className="text-xs text-[var(--clay-400)] mb-2">Properties available:</p>
          <div className="space-y-1">
            {error.availableProperties.map((prop, i) => (
              <div key={i} className="text-xs text-[var(--clay-500)] bg-[var(--clay-50)] px-3 py-1.5 rounded">{prop}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  // ─── Main render ───────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[var(--clay-900)]">Search Data</h2>
          <p className="text-sm text-[var(--clay-500)] mt-1">
            Search engine performance data from Google, Bing, and Analytics
          </p>
        </div>
        {(gscConnected || gaConnected || bingConnected) && (
          <div className="relative flex items-center gap-1 bg-[var(--clay-100)] p-1 rounded-lg" ref={datePickerRef}>
            <Calendar className="w-4 h-4 text-[var(--clay-400)] ml-2" />
            {DATE_RANGES.map((range) => (
              <button
                key={range.value}
                onClick={() => handleDateRangeChange(range.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  dateRange === range.value
                    ? 'bg-white text-[var(--clay-900)] shadow-sm'
                    : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'
                }`}
              >
                {range.label}
              </button>
            ))}
            <button
              onClick={() => setShowDatePicker(!showDatePicker)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                dateRange === 'custom'
                  ? 'bg-white text-[var(--clay-900)] shadow-sm'
                  : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'
              }`}
            >
              {dateRange === 'custom' && customStartDate && customEndDate
                ? `${new Date(customStartDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${new Date(customEndDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                : 'Custom'}
            </button>

            {/* Custom Date Picker Popover */}
            {showDatePicker && (
              <div className="absolute right-0 top-full mt-2 bg-white border border-[var(--clay-200)] rounded-xl shadow-xl z-40 p-5 w-[580px]">
                {/* Quick presets */}
                <div className="flex gap-2 mb-4 flex-wrap">
                  {[
                    { label: '7 days', d: 7 },
                    { label: '30 days', d: 30 },
                    { label: '3 months', d: 90 },
                    { label: '12 months', d: 365 },
                    { label: '24 months', d: 730 },
                  ].map((p) => {
                    const end = new Date();
                    const start = new Date();
                    start.setDate(start.getDate() - p.d);
                    const sStr = start.toISOString().split('T')[0];
                    const eStr = end.toISOString().split('T')[0];
                    const isActive = customStartDate === sStr && customEndDate === eStr;
                    return (
                      <button
                        key={p.d}
                        onClick={() => {
                          setCustomStartDate(sStr);
                          setCustomEndDate(eStr);
                          setPickingStart(true);
                        }}
                        className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                          isActive
                            ? 'bg-[var(--clay-800)] text-white border-[var(--clay-800)]'
                            : 'border-[var(--clay-200)] text-[var(--clay-700)] hover:bg-[var(--clay-50)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {/* Start / End date inputs */}
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="text-xs font-medium text-[var(--clay-500)] mb-1 block">Start Date</label>
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      max={customEndDate || new Date().toISOString().split('T')[0]}
                      className="w-full px-3 py-2 text-sm border border-[var(--clay-200)] rounded-lg focus:outline-none focus:border-[var(--clay-400)]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[var(--clay-500)] mb-1 block">End Date</label>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      min={customStartDate}
                      max={new Date().toISOString().split('T')[0]}
                      className="w-full px-3 py-2 text-sm border border-[var(--clay-200)] rounded-lg focus:outline-none focus:border-[var(--clay-400)]"
                    />
                  </div>
                </div>

                {/* Dual Calendar */}
                <DatePickerCalendar
                  calMonth={calMonth}
                  calYear={calYear}
                  customStartDate={customStartDate}
                  customEndDate={customEndDate}
                  onSelectDate={(dateStr) => {
                    if (pickingStart || (customStartDate && dateStr < customStartDate)) {
                      setCustomStartDate(dateStr);
                      setCustomEndDate('');
                      setPickingStart(false);
                    } else {
                      setCustomEndDate(dateStr);
                      setPickingStart(true);
                    }
                  }}
                  onPrevMonth={() => {
                    if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); }
                    else setCalMonth(calMonth - 1);
                  }}
                  onNextMonth={() => {
                    if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); }
                    else setCalMonth(calMonth + 1);
                  }}
                />

                {/* Actions */}
                <div className="flex items-center justify-end gap-3 mt-4 pt-3 border-t border-[var(--clay-100)]">
                  <button
                    onClick={handleCustomDateClear}
                    className="px-4 py-2 text-sm font-medium text-[var(--clay-600)] hover:text-[var(--clay-800)] transition-colors"
                  >
                    Clear
                  </button>
                  <button
                    onClick={handleCustomDateApply}
                    disabled={!customStartDate || !customEndDate}
                    className="px-6 py-2 text-sm font-medium text-white bg-[var(--clay-700)] rounded-lg hover:bg-[var(--clay-800)] transition-colors disabled:opacity-40"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Integration Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Google Search Console */}
        <div className={clsx('rounded-xl border p-5 transition-colors', gscConnected ? 'bg-blue-50/30 border-blue-200' : 'bg-white border-[var(--clay-200)]')}>
          {gscConnected ? (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--clay-800)]">Google Search Console</h3>
                <p className="text-xs text-[var(--clay-500)]">Search queries, clicks & impressions</p>
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-green-600">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-sm font-medium">Connected</span>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--clay-800)]">Google Search Console</h3>
                  <p className="text-xs text-[var(--clay-500)]">Search queries, clicks & impressions</p>
                </div>
              </div>
              <p className="text-sm text-[var(--clay-600)] mb-4">Connect to see organic search traffic data.</p>
              <button onClick={() => handleConnect('gsc')} className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)]">
                <Link2 className="w-4 h-4" /> Connect GSC
              </button>
            </div>
          )}
        </div>

        {/* Google Analytics */}
        <div className={clsx('rounded-xl border p-5 transition-colors', gaConnected ? 'bg-orange-50/30 border-orange-200' : 'bg-white border-[var(--clay-200)]')}>
          {gaConnected ? (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
                <BarChart3 className="w-4 h-4 text-orange-600" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--clay-800)]">Google Analytics 4</h3>
                <p className="text-xs text-[var(--clay-500)]">Site traffic & user sessions</p>
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-green-600">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-sm font-medium">Connected</span>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
                  <BarChart3 className="w-4 h-4 text-orange-600" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--clay-800)]">Google Analytics 4</h3>
                  <p className="text-xs text-[var(--clay-500)]">Site traffic & user sessions</p>
                </div>
              </div>
              <p className="text-sm text-[var(--clay-600)] mb-4">Connect GA4 to see site traffic and user analytics.</p>
              <button onClick={() => handleConnect('ga4')} className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)]">
                <Link2 className="w-4 h-4" /> Connect GA4
              </button>
            </div>
          )}
        </div>

        {/* Bing Webmaster Tools */}
        <div className={clsx('rounded-xl border p-5 transition-colors', bingConnected ? 'bg-teal-50/30 border-teal-200' : 'bg-white border-[var(--clay-200)]')}>
          {bingConnected ? (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-teal-100 flex items-center justify-center">
                <Globe className="w-4 h-4 text-teal-600" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--clay-800)]">Bing Webmaster Tools</h3>
                <p className="text-xs text-[var(--clay-500)]">Bing search performance data</p>
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-green-600">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-sm font-medium">Connected</span>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-teal-100 flex items-center justify-center">
                  <Globe className="w-4 h-4 text-teal-600" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--clay-800)]">Bing Webmaster Tools</h3>
                  <p className="text-xs text-[var(--clay-500)]">Bing search performance data</p>
                </div>
              </div>
              <p className="text-sm text-[var(--clay-600)] mb-4">Connect Bing to see search performance and prepare for Copilot AI citation data.</p>
              <button onClick={() => handleConnect('bing')} className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)]">
                <Link2 className="w-4 h-4" /> Connect Bing
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Data Section */}
      {(gscConnected || gaConnected || bingConnected) && (
        <>
          {/* Tabs */}
          <div className="flex gap-1 bg-[var(--clay-100)] p-1 rounded-lg w-fit">
            {gscConnected && (
              <button
                onClick={() => handleTabChange('gsc')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  activeTab === 'gsc' ? 'bg-white text-[var(--clay-900)] shadow-sm' : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'
                }`}
              >
                Search Console
              </button>
            )}
            {gaConnected && (
              <button
                onClick={() => handleTabChange('ga4')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  activeTab === 'ga4' ? 'bg-white text-[var(--clay-900)] shadow-sm' : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'
                }`}
              >
                Analytics
              </button>
            )}
            {bingConnected && (
              <button
                onClick={() => handleTabChange('bing')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  activeTab === 'bing' ? 'bg-white text-[var(--clay-900)] shadow-sm' : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'
                }`}
              >
                Bing
              </button>
            )}
          </div>

          {/* ═══════════════════ GSC Section ═══════════════════ */}
          {activeTab === 'gsc' && gscConnected && (
            gscLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" />
                <span className="ml-2 text-sm text-[var(--clay-500)]">Loading Search Console data...</span>
              </div>
            ) : gscError ? renderError(gscError, 'gsc') : gscData ? (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><MousePointerClick className="w-4 h-4" /><span className="text-xs font-medium">Total Clicks</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(gscData.totals.clicks)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Eye className="w-4 h-4" /><span className="text-xs font-medium">Impressions</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(gscData.totals.impressions)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><ArrowUpRight className="w-4 h-4" /><span className="text-xs font-medium">Avg CTR</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{gscData.totals.avgCtr}%</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><TrendingUp className="w-4 h-4" /><span className="text-xs font-medium">Avg Position</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{gscData.totals.avgPosition}</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                  <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Clicks & Impressions ({dateRange === 'custom' ? 'Custom range' : `Last ${dateRange} days`})</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={gscData.daily}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--clay-100)" />
                        <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                        <YAxis tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                        <Tooltip labelFormatter={formatDate} />
                        <Area type="monotone" dataKey="clicks" stroke="#4285F4" fill="#4285F4" fillOpacity={0.1} strokeWidth={2} name="Clicks" />
                        <Area type="monotone" dataKey="impressions" stroke="#34A853" fill="#34A853" fillOpacity={0.05} strokeWidth={2} name="Impressions" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Top Search Queries</h3>
                    <div className="space-y-3">
                      {gscData.topQueries.map((q, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)] truncate flex-1 mr-4">{q.query}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(q.clicks)} clicks</span>
                            <span>{formatNumber(q.impressions)} imp</span>
                          </div>
                        </div>
                      ))}
                      {gscData.topQueries.length === 0 && <p className="text-sm text-[var(--clay-400)]">No query data</p>}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Top Pages</h3>
                    <div className="space-y-3">
                      {gscData.topPages.map((p, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)] truncate flex-1 mr-4">{new URL(p.page).pathname}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(p.clicks)} clicks</span>
                            <span>{formatNumber(p.impressions)} imp</span>
                          </div>
                        </div>
                      ))}
                      {gscData.topPages.length === 0 && <p className="text-sm text-[var(--clay-400)]">No page data</p>}
                    </div>
                  </div>
                </div>
              </div>
            ) : null
          )}

          {/* ═══════════════════ Bing Section ═══════════════════ */}
          {activeTab === 'bing' && bingConnected && (
            bingLoading && !bingData ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" />
                <span className="ml-2 text-sm text-[var(--clay-500)]">Loading Bing data...</span>
              </div>
            ) : bingError ? renderError(bingError, 'bing') : bingData ? (
              <div className="space-y-6">
                {/* Stat cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Zap className="w-4 h-4 text-teal-500" /><span className="text-xs font-medium">Total Clicks</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(bingData.totals.clicks)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Eye className="w-4 h-4 text-blue-500" /><span className="text-xs font-medium">Impressions</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(bingData.totals.impressions)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><TrendingUp className="w-4 h-4 text-green-500" /><span className="text-xs font-medium">Avg CTR</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{bingData.totals.avgCtr}%</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><TrendingUp className="w-4 h-4 text-purple-500" /><span className="text-xs font-medium">Avg Position</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{bingData.totals.avgPosition || '—'}</p>
                  </div>
                </div>

                {/* Chart */}
                {bingData.daily && bingData.daily.length > 0 && (
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Bing Clicks & Impressions ({dateRange === 'custom' ? 'Custom range' : `Last ${dateRange} days`})</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={bingData.daily}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--clay-100)" />
                          <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                          <YAxis tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                          <Tooltip labelFormatter={formatDate} />
                          <Area type="monotone" dataKey="clicks" stroke="#008373" fill="#008373" fillOpacity={0.1} strokeWidth={2} name="Clicks" />
                          <Area type="monotone" dataKey="impressions" stroke="#0891b2" fill="#0891b2" fillOpacity={0.05} strokeWidth={2} name="Impressions" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Top Queries & Pages */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Top Bing Queries</h3>
                    <div className="space-y-3">
                      {(bingData.topQueries || []).map((q: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)] truncate flex-1 mr-4">{q.query}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(q.clicks)} clicks</span>
                            <span>{formatNumber(q.impressions)} imp</span>
                          </div>
                        </div>
                      ))}
                      {(!bingData.topQueries || bingData.topQueries.length === 0) && <p className="text-sm text-[var(--clay-400)]">No query data</p>}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Top Bing Pages</h3>
                    <div className="space-y-3">
                      {(bingData.topPages || []).map((p: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)] truncate flex-1 mr-4">{(p.page || '').replace(/^https?:\/\/[^/]+/, '')}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(p.clicks)} clicks</span>
                            <span>{formatNumber(p.impressions)} imp</span>
                          </div>
                        </div>
                      ))}
                      {(!bingData.topPages || bingData.topPages.length === 0) && <p className="text-sm text-[var(--clay-400)]">No page data</p>}
                    </div>
                  </div>
                </div>
              </div>
            ) : null
          )}

          {/* ═══════════════════ GA4 Section (regular overview only) ═══════════════════ */}
          {activeTab === 'ga4' && gaConnected && (
            ga4Loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" />
                <span className="ml-2 text-sm text-[var(--clay-500)]">Loading Analytics data...</span>
              </div>
            ) : ga4Error ? renderError(ga4Error, 'ga4') : ga4Data ? (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Users className="w-4 h-4" /><span className="text-xs font-medium">Users</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(ga4Data.totals.users)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><BarChart3 className="w-4 h-4" /><span className="text-xs font-medium">Sessions</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(ga4Data.totals.sessions)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Eye className="w-4 h-4" /><span className="text-xs font-medium">Page Views</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(ga4Data.totals.pageViews)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                    <div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Clock className="w-4 h-4" /><span className="text-xs font-medium">Bounce Rate</span></div>
                    <p className="text-2xl font-bold text-[var(--clay-900)]">{ga4Data.totals.avgBounceRate}%</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                  <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Users & Sessions ({dateRange === 'custom' ? 'Custom range' : `Last ${dateRange} days`})</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={ga4Data.daily}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--clay-100)" />
                        <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                        <YAxis tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                        <Tooltip labelFormatter={formatDate} />
                        <Area type="monotone" dataKey="users" stroke="#E37400" fill="#E37400" fillOpacity={0.1} strokeWidth={2} name="Users" />
                        <Area type="monotone" dataKey="sessions" stroke="#4285F4" fill="#4285F4" fillOpacity={0.05} strokeWidth={2} name="Sessions" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Traffic Sources</h3>
                    <div className="space-y-3">
                      {ga4Data.sources.map((s, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)]">{s.channel}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(s.sessions)} sessions</span>
                            <span>{formatNumber(s.users)} users</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                    <h3 className="text-sm font-semibold text-[var(--clay-800)] mb-4">Top Pages</h3>
                    <div className="space-y-3">
                      {ga4Data.topPages.slice(0, 10).map((p, i) => (
                        <div key={i} className="flex items-center justify-between text-sm">
                          <span className="text-[var(--clay-700)] truncate flex-1 mr-4">{p.page}</span>
                          <div className="flex items-center gap-4 text-[var(--clay-500)] text-xs whitespace-nowrap">
                            <span>{formatNumber(p.pageViews)} views</span>
                            <span>{formatNumber(p.users)} users</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : null
          )}
        </>
      )}

      {/* Empty state */}
      {!gscConnected && !gaConnected && !bingConnected && (
        <div className="bg-white rounded-xl p-12 border border-[var(--clay-200)] text-center">
          <BarChart3 className="w-16 h-16 text-[var(--clay-200)] mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-[var(--clay-800)] mb-2">No search data yet</h3>
          <p className="text-sm text-[var(--clay-500)] max-w-md mx-auto mb-6">
            Connect Google Search Console, Google Analytics, or Bing Webmaster Tools to see your search performance data.
          </p>
        </div>
      )}
    </div>
  );
}
