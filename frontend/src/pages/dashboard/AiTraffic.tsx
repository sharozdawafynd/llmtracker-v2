import { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Users,
  BarChart3,
  Loader2,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  Link2,
  Search,
  X,
  Monitor,
  Smartphone,
  Tablet,
  Globe,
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
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { api } from '../../api';

// ─── Types ───────────────────────────────────────────────────────────

interface AiSourceSummary { name: string; sessions: number; percentage: number; color: string; }
interface AiPageData { page: string; sessions: number; engaged: number; users: number; avgDuration: number; sources: string[]; }
interface CountryData { country: string; sessions: number; users: number; }
interface DeviceData { device: string; sessions: number; percentage: number; }
interface BrowserData { browser: string; sessions: number; percentage: number; }

interface AiTrafficData {
  daily: Array<Record<string, any>>;
  sources: AiSourceSummary[];
  pages: AiPageData[];
  totalSessions: number;
  totalUsers: number;
  aiSourceDefinitions: Array<{ name: string; color: string }>;
  countries: CountryData[];
  devices: DeviceData[];
  browsers: BrowserData[];
}

// ─── Constants ───────────────────────────────────────────────────────

const DATE_RANGES = [
  { label: '7 days', value: '7' },
  { label: '14 days', value: '14' },
  { label: '28 days', value: '28' },
  { label: '90 days', value: '90' },
];

const AI_SOURCE_COLORS: Record<string, string> = {
  'ChatGPT': '#74AA9C', 'Perplexity AI': '#20808D', 'Microsoft Copilot': '#7B83EB',
  'Gemini': '#8E75B2', 'Claude': '#D4A574', 'Grok': '#1DA1F2',
  'DeepSeek': '#4D6BFE', 'Meta AI': '#0668E1', 'You.com': '#6C5CE7',
  'Phind': '#22C55E', 'Poe': '#5F48C2', 'Kagi': '#FFB319',
  'HuggingChat': '#FFD21E', 'Jasper': '#E11D48', 'Writesonic': '#6366F1', 'Copy.ai': '#8B5CF6',
};

const ALL_AI_FILTER_OPTIONS = ['All AI Sources','ChatGPT','Perplexity AI','Microsoft Copilot','Gemini','Claude','Grok','DeepSeek','Meta AI','You.com','Phind','Poe','Kagi','HuggingChat','Jasper','Writesonic','Copy.ai'];

const DEVICE_COLORS: Record<string, string> = { desktop: '#4285F4', mobile: '#34A853', tablet: '#FBBC05' };
const DEVICE_ICONS: Record<string, any> = { desktop: Monitor, mobile: Smartphone, tablet: Tablet };

// ─── Helpers ─────────────────────────────────────────────────────────

function formatNumber(n: number) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDate(d: any) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function AISourceIcon({ name, size = 20 }: { name: string; size?: number }) {
  const s = size;
  const brandIcons: Record<string, { color: string; path: string }> = {
    'ChatGPT': { color: '#10A37F', path: 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z' },
    'Perplexity AI': { color: '#1FB8CD', path: 'M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z' },
    'Gemini': { color: '#8E75B2', path: 'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81' },
    'Claude': { color: '#D97757', path: 'M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm3.4 16.8h-1.6l-1.5-3.2h-1v3.2H9.7V7.2h3.1c1.8 0 3 1.1 3 2.8 0 1.3-.7 2.2-1.8 2.6l1.4 4.2zm-2.6-8h-1.5v3.2h1.5c1 0 1.5-.6 1.5-1.6s-.5-1.6-1.5-1.6z' },
    'Meta AI': { color: '#0467DF', path: 'M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973.08.342.17.625.265.86.098.235.22.49.371.761.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843.35-.3.614-.64.81-.973.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028c-.404-.67-.815-1.33-1.255-1.98.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533.336-.194.7-.285 1.088-.285z' },
  };
  const brand = brandIcons[name];
  if (brand) {
    return (
      <span className="shrink-0 inline-flex" title={name}>
        <svg width={s} height={s} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="12" fill={brand.color} /><g transform="translate(4, 4) scale(0.6667)"><path d={brand.path} fill="white" /></g></svg>
      </span>
    );
  }
  const color = AI_SOURCE_COLORS[name] || '#888';
  return <div className="rounded-full flex items-center justify-center text-white font-bold shrink-0" style={{ width: s, height: s, backgroundColor: color, fontSize: s * 0.45 }} title={name}>{name.charAt(0)}</div>;
}

// ─── Calendar ────────────────────────────────────────────────────────

function DatePickerCalendar({ calMonth, calYear, customStartDate, customEndDate, onSelectDate, onPrevMonth, onNextMonth }: { calMonth: number; calYear: number; customStartDate: string; customEndDate: string; onSelectDate: (d: string) => void; onPrevMonth: () => void; onNextMonth: () => void; }) {
  const DAYS = ['Su','Mo','Tu','We','Th','Fr','Sa'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const today = new Date().toISOString().split('T')[0];
  const buildMonth = (month: number, year: number) => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weeks: Array<Array<{ day: number; dateStr: string } | null>> = [];
    let week: Array<{ day: number; dateStr: string } | null> = Array(firstDay).fill(null);
    for (let d = 1; d <= daysInMonth; d++) { const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`; week.push({ day: d, dateStr }); if (week.length === 7) { weeks.push(week); week = []; } }
    if (week.length > 0) { while (week.length < 7) week.push(null); weeks.push(week); }
    return weeks;
  };
  const nm = calMonth === 11 ? 0 : calMonth + 1;
  const ny = calMonth === 11 ? calYear + 1 : calYear;
  const renderMonth = (month: number, year: number) => {
    const weeks = buildMonth(month, year);
    return (<div><div className="text-sm font-semibold text-[var(--clay-800)] text-center mb-3">{MONTHS[month]} {year}</div><div className="grid grid-cols-7 gap-0">{DAYS.map((d) => (<div key={d} className="text-center text-xs font-medium text-[var(--clay-400)] py-1">{d}</div>))}{weeks.flat().map((cell, i) => { if (!cell) return <div key={`e-${i}`} className="py-1.5" />; const isFuture = cell.dateStr > today; const isStart = cell.dateStr === customStartDate; const isEnd = cell.dateStr === customEndDate; const isInRange = customStartDate && customEndDate && cell.dateStr > customStartDate && cell.dateStr < customEndDate; return (<button key={cell.dateStr} disabled={isFuture} onClick={() => onSelectDate(cell.dateStr)} className={`py-1.5 text-sm rounded-full transition-colors ${isStart || isEnd ? 'bg-[var(--clay-800)] text-white font-semibold' : isInRange ? 'bg-[var(--clay-100)] text-[var(--clay-800)]' : isFuture ? 'text-[var(--clay-300)] cursor-not-allowed' : 'text-[var(--clay-700)] hover:bg-[var(--clay-100)]'}`}>{cell.day}</button>); })}</div></div>);
  };
  return (<div><div className="flex items-center justify-end mb-2 gap-2"><button onClick={onPrevMonth} className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[var(--clay-100)]"><ChevronLeft className="w-4 h-4 text-[var(--clay-500)]" /></button><button onClick={onNextMonth} className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-[var(--clay-100)]"><ChevronRight className="w-4 h-4 text-[var(--clay-500)]" /></button></div><div className="grid grid-cols-2 gap-6">{renderMonth(calMonth, calYear)}{renderMonth(nm, ny)}</div></div>);
}

// ─── Component ───────────────────────────────────────────────────────

export default function AiTrafficPage() {
  const [ga4Connected, setGa4Connected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AiTrafficData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dateRange, setDateRange] = useState('28');
  const [aiSourceFilter, setAiSourceFilter] = useState('All AI Sources');
  const [showAiDropdown, setShowAiDropdown] = useState(false);
  const [showViewAllModal, setShowViewAllModal] = useState(false);
  const [viewAllSearch, setViewAllSearch] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [pickingStart, setPickingStart] = useState(true);
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calYear, setCalYear] = useState(new Date().getFullYear());

  const aiDropdownRef = useRef<HTMLDivElement>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (aiDropdownRef.current && !aiDropdownRef.current.contains(e.target as Node)) setShowAiDropdown(false);
      if (datePickerRef.current && !datePickerRef.current.contains(e.target as Node)) setShowDatePicker(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  useEffect(() => {
    api.fetch('/api/integrations/status').then(r => r.json()).then(s => { setGa4Connected(s.ga4 || false); if (s.ga4) fetchData('28'); }).catch(console.error).finally(() => setLoading(false));
  }, []);

  const buildDateParams = (d: string) => d === 'custom' && customStartDate && customEndDate ? `startDate=${customStartDate}&endDate=${customEndDate}` : `days=${d}`;

  const fetchData = async (days: string, source?: string) => {
    setDataLoading(true);
    const sourceParam = (source && source !== 'All AI Sources') ? `&source=${encodeURIComponent(source)}` : '';
    try { const res = await api.fetch(`/api/integrations/ga4/ai-traffic?${buildDateParams(days)}${sourceParam}`); if (res.ok) setData(await res.json()); } catch { console.error('Failed to fetch AI traffic'); } finally { setDataLoading(false); }
  };

  const handleDateRangeChange = (range: string) => { setDateRange(range); setShowDatePicker(false); fetchData(range, aiSourceFilter); };
  const handleCustomDateApply = () => { if (!customStartDate || !customEndDate) return; setDateRange('custom'); setShowDatePicker(false); fetchData('custom', aiSourceFilter); };

  const filteredChartData = data?.daily.map((row) => aiSourceFilter === 'All AI Sources' ? row : { date: row.date, [aiSourceFilter]: row[aiSourceFilter] || 0 }) || [];
  const activeSourceNames = aiSourceFilter === 'All AI Sources' ? (data?.sources.map(s => s.name) || []) : [aiSourceFilter];
  const filteredPages = (data?.pages || []).filter(p => { if (!viewAllSearch.trim()) return true; const q = viewAllSearch.toLowerCase(); return p.page.toLowerCase().includes(q) || p.sources.some(s => s.toLowerCase().includes(q)); });

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" /></div>;

  if (!ga4Connected) {
    return (
      <div className="space-y-6">
        <div><h2 className="text-xl font-semibold text-[var(--clay-900)]">AI Traffic</h2><p className="text-sm text-[var(--clay-500)] mt-1">Track visitors coming from AI platforms like ChatGPT, Perplexity, Gemini, and more</p></div>
        <div className="bg-white rounded-xl p-12 border border-[var(--clay-200)] text-center">
          <Bot className="w-16 h-16 text-[var(--clay-200)] mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-[var(--clay-800)] mb-2">Connect Google Analytics to see AI traffic</h3>
          <p className="text-sm text-[var(--clay-500)] max-w-md mx-auto mb-6">AI traffic data is powered by Google Analytics 4. Connect your GA4 account to see which AI platforms are sending visitors to your site.</p>
          <button onClick={async () => { try { const r = await api.fetch('/api/integrations/connect?type=ga4'); const d = await r.json(); if (d.url) window.location.href = d.url; } catch {} }} className="inline-flex items-center gap-2 bg-[var(--clay-600)] text-white px-6 py-3 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)]"><Link2 className="w-4 h-4" /> Connect Google Analytics</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div><h2 className="text-xl font-semibold text-[var(--clay-900)]">AI Traffic</h2><p className="text-sm text-[var(--clay-500)] mt-1">Visitors from AI platforms like ChatGPT, Perplexity, Gemini, Claude, and more</p></div>
        <div className="relative flex items-center gap-1 bg-[var(--clay-100)] p-1 rounded-lg" ref={datePickerRef}>
          <Calendar className="w-4 h-4 text-[var(--clay-400)] ml-2" />
          {DATE_RANGES.map(r => (<button key={r.value} onClick={() => handleDateRangeChange(r.value)} className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${dateRange === r.value ? 'bg-white text-[var(--clay-900)] shadow-sm' : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'}`}>{r.label}</button>))}
          <button onClick={() => setShowDatePicker(!showDatePicker)} className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${dateRange === 'custom' ? 'bg-white text-[var(--clay-900)] shadow-sm' : 'text-[var(--clay-600)] hover:text-[var(--clay-800)]'}`}>
            {dateRange === 'custom' && customStartDate && customEndDate ? `${new Date(customStartDate).toLocaleDateString('en-US',{month:'short',day:'numeric'})} – ${new Date(customEndDate).toLocaleDateString('en-US',{month:'short',day:'numeric'})}` : 'Custom'}
          </button>
          {showDatePicker && (
            <div className="absolute right-0 top-full mt-2 bg-white border border-[var(--clay-200)] rounded-xl shadow-xl z-40 p-5 w-[580px]">
              <div className="flex gap-2 mb-4 flex-wrap">
                {[{label:'7 days',d:7},{label:'30 days',d:30},{label:'3 months',d:90},{label:'12 months',d:365},{label:'24 months',d:730}].map(p => { const end = new Date(); const start = new Date(); start.setDate(start.getDate()-p.d); const sStr = start.toISOString().split('T')[0]; const eStr = end.toISOString().split('T')[0]; const isActive = customStartDate === sStr && customEndDate === eStr; return (<button key={p.d} onClick={() => {setCustomStartDate(sStr);setCustomEndDate(eStr);setPickingStart(true);}} className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${isActive ? 'bg-[var(--clay-800)] text-white border-[var(--clay-800)]' : 'border-[var(--clay-200)] text-[var(--clay-700)] hover:bg-[var(--clay-50)]'}`}>{p.label}</button>); })}
              </div>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div><label className="text-xs font-medium text-[var(--clay-500)] mb-1 block">Start Date</label><input type="date" value={customStartDate} onChange={e => setCustomStartDate(e.target.value)} max={customEndDate || new Date().toISOString().split('T')[0]} className="w-full px-3 py-2 text-sm border border-[var(--clay-200)] rounded-lg focus:outline-none focus:border-[var(--clay-400)]" /></div>
                <div><label className="text-xs font-medium text-[var(--clay-500)] mb-1 block">End Date</label><input type="date" value={customEndDate} onChange={e => setCustomEndDate(e.target.value)} min={customStartDate} max={new Date().toISOString().split('T')[0]} className="w-full px-3 py-2 text-sm border border-[var(--clay-200)] rounded-lg focus:outline-none focus:border-[var(--clay-400)]" /></div>
              </div>
              <DatePickerCalendar calMonth={calMonth} calYear={calYear} customStartDate={customStartDate} customEndDate={customEndDate} onSelectDate={dateStr => { if (pickingStart || (customStartDate && dateStr < customStartDate)) { setCustomStartDate(dateStr); setCustomEndDate(''); setPickingStart(false); } else { setCustomEndDate(dateStr); setPickingStart(true); } }} onPrevMonth={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(calYear-1); } else setCalMonth(calMonth-1); }} onNextMonth={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(calYear+1); } else setCalMonth(calMonth+1); }} />
              <div className="flex items-center justify-end gap-3 mt-4 pt-3 border-t border-[var(--clay-100)]">
                <button onClick={() => {setCustomStartDate('');setCustomEndDate('');setPickingStart(true);}} className="px-4 py-2 text-sm font-medium text-[var(--clay-600)] hover:text-[var(--clay-800)]">Clear</button>
                <button onClick={handleCustomDateApply} disabled={!customStartDate||!customEndDate} className="px-6 py-2 text-sm font-medium text-white bg-[var(--clay-700)] rounded-lg hover:bg-[var(--clay-800)] disabled:opacity-40">Apply</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {dataLoading && !data ? (
        <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-[var(--clay-400)]" /><span className="ml-2 text-sm text-[var(--clay-500)]">Loading AI traffic data...</span></div>
      ) : data ? (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]"><div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Bot className="w-4 h-4" /><span className="text-xs font-medium">AI Sessions</span></div><p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(data.totalSessions)}</p></div>
            <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]"><div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Users className="w-4 h-4" /><span className="text-xs font-medium">AI Users</span></div><p className="text-2xl font-bold text-[var(--clay-900)]">{formatNumber(data.totalUsers)}</p></div>
            <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]"><div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><BarChart3 className="w-4 h-4" /><span className="text-xs font-medium">Top Source</span></div><p className="text-2xl font-bold text-[var(--clay-900)]">{data.sources[0]?.name || '—'}</p></div>
            <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]"><div className="flex items-center gap-2 text-[var(--clay-500)] mb-1"><Globe className="w-4 h-4" /><span className="text-xs font-medium">Sources Detected</span></div><p className="text-2xl font-bold text-[var(--clay-900)]">{data.sources.length}</p></div>
          </div>

          {/* AI Source Filter */}
          <div className="flex items-center gap-3">
            <div className="relative" ref={aiDropdownRef}>
              <button onClick={() => setShowAiDropdown(!showAiDropdown)} className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--clay-200)] rounded-lg text-sm font-medium text-[var(--clay-700)] hover:bg-[var(--clay-50)]">
                <Bot className="w-4 h-4 text-[var(--clay-400)]" />{aiSourceFilter}<ChevronDown className={`w-4 h-4 text-[var(--clay-400)] transition-transform ${showAiDropdown ? 'rotate-180' : ''}`} />
              </button>
              {showAiDropdown && (
                <div className="absolute top-full left-0 mt-1 w-56 bg-white border border-[var(--clay-200)] rounded-xl shadow-lg z-30 py-1 max-h-80 overflow-y-auto">
                  {ALL_AI_FILTER_OPTIONS.map(opt => (<button key={opt} onClick={() => {setAiSourceFilter(opt);setShowAiDropdown(false);fetchData(dateRange, opt);}} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--clay-50)] text-left">{opt === 'All AI Sources' ? <Bot className="w-5 h-5 text-[var(--clay-500)]" /> : <AISourceIcon name={opt} size={20} />}<span className="text-sm text-[var(--clay-700)]">{opt}</span>{aiSourceFilter === opt && <CheckCircle className="w-4 h-4 text-green-600 ml-auto" />}</button>))}
                </div>
              )}
            </div>
          </div>

          {/* Chart + Top Sources */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <div className="lg:col-span-3 bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <h3 className="text-base font-semibold text-[var(--clay-900)]">AI Source Visitors</h3>
              <p className="text-xs text-[var(--clay-500)] mt-0.5 mb-4">Visitors from {aiSourceFilter === 'All AI Sources' ? 'all AI sources' : aiSourceFilter} over the selected period</p>
              <div className="h-72">
                {filteredChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={filteredChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--clay-100)" />
                      <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 12 }} stroke="var(--clay-300)" />
                      <YAxis tick={{ fontSize: 12 }} stroke="var(--clay-300)" allowDecimals={false} />
                      <Tooltip labelFormatter={formatDate} />
                      {activeSourceNames.map(name => (<Area key={name} type="monotone" dataKey={name} stroke={AI_SOURCE_COLORS[name]||'#888'} fill={AI_SOURCE_COLORS[name]||'#888'} fillOpacity={0.08} strokeWidth={2} name={name} />))}
                      {activeSourceNames.length > 1 && <Legend verticalAlign="bottom" height={36} iconType="circle" iconSize={8} formatter={(v: string) => <span className="text-xs text-[var(--clay-600)]">{v}</span>} />}
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <div className="flex items-center justify-center h-full text-sm text-[var(--clay-400)]">No AI traffic data for this period</div>}
              </div>
            </div>
            <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <h3 className="text-base font-semibold text-[var(--clay-900)] mb-4">Top Sources</h3>
              <div className="space-y-4">
                {data.sources.map(s => (<div key={s.name}><div className="flex items-center justify-between mb-1"><div className="flex items-center gap-2"><AISourceIcon name={s.name} size={20} /><span className="text-sm text-[var(--clay-700)]">{s.name}</span></div><div className="flex items-center gap-2 text-sm"><span className="text-[var(--clay-500)]">{s.percentage}%</span><span className="font-medium text-[var(--clay-800)]">{s.sessions}</span></div></div><div className="h-1.5 bg-[var(--clay-100)] rounded-full overflow-hidden"><div className="h-full rounded-full" style={{width:`${s.percentage}%`,backgroundColor:s.color}} /></div></div>))}
                {data.sources.length === 0 && <p className="text-sm text-[var(--clay-400)]">No AI traffic detected</p>}
              </div>
              {data.totalSessions > 0 && <div className="mt-6 pt-4 border-t border-[var(--clay-200)] flex items-center justify-between"><span className="text-sm font-medium text-[var(--clay-700)]">Total</span><span className="text-lg font-bold text-[var(--clay-900)]">{formatNumber(data.totalSessions)}</span></div>}
            </div>
          </div>

          {/* Country + Device */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <h3 className="text-base font-semibold text-[var(--clay-900)] mb-4">Country Breakdown</h3>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full">
                  <thead><tr className="border-b border-[var(--clay-200)]"><th className="text-left text-xs font-medium text-[var(--clay-400)] uppercase py-2">Country</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase py-2">Sessions</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase py-2">Users</th></tr></thead>
                  <tbody>
                    {(data.countries||[]).map((c,i) => (<tr key={i} className="border-b border-[var(--clay-100)] hover:bg-[var(--clay-50)]"><td className="py-2.5 text-sm text-[var(--clay-700)]">{c.country}</td><td className="py-2.5 text-sm text-right font-medium text-[var(--clay-800)]">{formatNumber(c.sessions)}</td><td className="py-2.5 text-sm text-right text-[var(--clay-600)]">{formatNumber(c.users)}</td></tr>))}
                    {(!data.countries||data.countries.length===0) && <tr><td colSpan={3} className="text-center py-6 text-sm text-[var(--clay-400)]">No country data</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <h3 className="text-base font-semibold text-[var(--clay-900)] mb-4">Device Breakdown</h3>
              {data.devices && data.devices.length > 0 ? (
                <div className="flex items-center gap-8">
                  <div className="w-48 h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart><Pie data={data.devices} dataKey="sessions" nameKey="device" cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2}>{data.devices.map((d,i) => <Cell key={i} fill={DEVICE_COLORS[d.device.toLowerCase()]||'#888'} />)}</Pie><Tooltip formatter={(v: any) => formatNumber(Number(v))} /></PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex-1 space-y-4">
                    {data.devices.map(d => { const Icon = DEVICE_ICONS[d.device.toLowerCase()] || Monitor; const color = DEVICE_COLORS[d.device.toLowerCase()] || '#888'; return (<div key={d.device} className="flex items-center gap-3"><div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{backgroundColor:`${color}15`}}><Icon className="w-4 h-4" style={{color}} /></div><div className="flex-1"><div className="flex items-center justify-between"><span className="text-sm font-medium text-[var(--clay-700)] capitalize">{d.device}</span><span className="text-sm font-medium text-[var(--clay-800)]">{d.percentage}%</span></div><div className="text-xs text-[var(--clay-500)]">{formatNumber(d.sessions)} sessions</div></div></div>); })}
                  </div>
                </div>
              ) : <p className="text-sm text-[var(--clay-400)] text-center py-8">No device data</p>}
            </div>
          </div>

          {/* Browser */}
          <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
            <h3 className="text-base font-semibold text-[var(--clay-900)] mb-4">Browser Breakdown</h3>
            {data.browsers && data.browsers.length > 0 ? (
              <div className="space-y-3">
                {data.browsers.map(b => (<div key={b.browser} className="flex items-center gap-4"><span className="text-sm text-[var(--clay-700)] w-32 truncate">{b.browser}</span><div className="flex-1 h-2 bg-[var(--clay-100)] rounded-full overflow-hidden"><div className="h-full bg-[var(--clay-500)] rounded-full" style={{width:`${b.percentage}%`}} /></div><span className="text-sm text-[var(--clay-600)] w-16 text-right">{b.percentage}%</span><span className="text-sm font-medium text-[var(--clay-800)] w-20 text-right">{formatNumber(b.sessions)}</span></div>))}
              </div>
            ) : <p className="text-sm text-[var(--clay-400)] text-center py-8">No browser data</p>}
          </div>

          {/* Landing Pages */}
          <div className="bg-white rounded-xl border border-[var(--clay-200)]">
            <div className="flex items-center justify-between px-6 pt-6 pb-4">
              <div><h3 className="text-base font-semibold text-[var(--clay-900)]">Top Landing Pages</h3><p className="text-xs text-[var(--clay-500)] mt-0.5">Pages receiving the most AI-referred traffic</p></div>
              {data.pages.length > 10 && <button onClick={() => setShowViewAllModal(true)} className="px-4 py-2 text-sm font-medium text-[var(--clay-600)] border border-[var(--clay-200)] rounded-lg hover:bg-[var(--clay-50)]">View all</button>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead><tr className="border-b border-[var(--clay-200)]"><th className="text-left text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Landing Page</th><th className="text-center text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Sources</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Sessions</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Engaged</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Avg. Duration</th></tr></thead>
                <tbody>
                  {data.pages.length === 0 ? (<tr><td colSpan={5} className="text-center py-8 text-sm text-[var(--clay-400)]">No page data available</td></tr>) : data.pages.slice(0,10).map((p,i) => (
                    <tr key={i} className="border-b border-[var(--clay-100)] hover:bg-[var(--clay-50)]">
                      <td className="py-3 px-4"><span className="text-sm text-[var(--clay-700)] bg-[var(--clay-100)] px-2 py-1 rounded inline-block max-w-xs truncate">{p.page}</span></td>
                      <td className="py-3 px-4"><div className="flex items-center justify-center gap-1">{p.sources.map(s => <AISourceIcon key={s} name={s} size={22} />)}{p.sources.length === 0 && <span className="text-xs text-[var(--clay-300)]">—</span>}</div></td>
                      <td className="py-3 px-4 text-right text-sm font-medium text-[var(--clay-800)]">{p.sessions}</td>
                      <td className="py-3 px-4 text-right text-sm text-[var(--clay-600)]">{p.engaged}</td>
                      <td className="py-3 px-4 text-right text-sm text-[var(--clay-600)]">{p.avgDuration ? formatDuration(p.avgDuration) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* View All Modal */}
          {showViewAllModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="fixed inset-0 bg-black/40" onClick={() => setShowViewAllModal(false)} />
              <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">
                <div className="flex items-center justify-between px-6 pt-6 pb-4"><h3 className="text-lg font-semibold text-[var(--clay-900)]">All AI Landing Pages</h3><button onClick={() => setShowViewAllModal(false)} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-[var(--clay-100)]"><X className="w-5 h-5 text-[var(--clay-500)]" /></button></div>
                <div className="px-6 pb-4"><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--clay-400)]" /><input type="text" placeholder="Search pages or sources..." value={viewAllSearch} onChange={e => setViewAllSearch(e.target.value)} className="pl-9 pr-4 py-2 text-sm border border-[var(--clay-200)] rounded-lg w-64 focus:outline-none focus:border-[var(--clay-400)]" /></div></div>
                <div className="flex-1 overflow-y-auto px-6">
                  <table className="w-full">
                    <thead><tr className="border-b border-[var(--clay-200)]"><th className="text-left text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Landing Page</th><th className="text-center text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Sources</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Sessions</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Engaged</th><th className="text-right text-xs font-medium text-[var(--clay-400)] uppercase tracking-wider py-3 px-4">Avg. Duration</th></tr></thead>
                    <tbody>
                      {filteredPages.map((p,i) => (<tr key={i} className="border-b border-[var(--clay-100)] hover:bg-[var(--clay-50)]"><td className="py-3 px-4"><span className="text-sm text-[var(--clay-700)] bg-[var(--clay-100)] px-2 py-1 rounded inline-block max-w-xs truncate">{p.page}</span></td><td className="py-3 px-4"><div className="flex items-center justify-center gap-1">{p.sources.map(s => <AISourceIcon key={s} name={s} size={22} />)}</div></td><td className="py-3 px-4 text-right text-sm font-medium text-[var(--clay-800)]">{p.sessions}</td><td className="py-3 px-4 text-right text-sm text-[var(--clay-600)]">{p.engaged}</td><td className="py-3 px-4 text-right text-sm text-[var(--clay-600)]">{p.avgDuration ? formatDuration(p.avgDuration) : '—'}</td></tr>))}
                      {filteredPages.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-sm text-[var(--clay-400)]">No matching pages</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="px-6 py-4 border-t border-[var(--clay-200)]"><button onClick={() => setShowViewAllModal(false)} className="w-full py-2.5 text-sm font-medium text-[var(--clay-600)] hover:bg-[var(--clay-50)] rounded-lg border border-[var(--clay-200)]">Close</button></div>
              </div>
            </div>
          )}
        </>
      ) : <div className="flex items-center justify-center py-12"><p className="text-sm text-[var(--clay-400)]">No AI traffic data available</p></div>}
    </div>
  );
}
