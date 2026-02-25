import { useEffect, useState, useMemo, useRef } from 'react';
import {
  Eye,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Info,
  ExternalLink,
  RefreshCw,
  Users,
  Plus,
  X,
  Loader2,
  Zap,
  Trash2,
  ChevronDown,
  Filter,
  Cpu,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import clsx from 'clsx';
import { api } from '../../api';

/* ── Types ── */
interface Report {
  id: string;
  visibilityScore: number | null;
  presenceRate: number | null;
  shareOfVoice: number | null;
  avgRank: number | null;
  totalMentions: number | null;
  totalQueries: number | null;
  reportJson: string | null;
  createdAt: string;
}

interface DomainScore {
  domain: string;
  isPrimary: boolean;
  visibilityScore: number;
  presenceRate: number;
  shareOfVoice: number;
  totalMentions: number;
  avgRank: number;
  sentiment: { positive: number; neutral: number; negative: number };
  perLlm: Record<string, number>;
  position: { top: number; middle: number; bottom: number };
  usage: { used: number; cited: number };
}

interface SourceDomain {
  domain: string;
  count: number;
  models: string[];
  avgCitations: number;
  isPrimary: boolean;
  isCompetitor: boolean;
  articleTypes: string[];
}

/* ── Brand colors ── */
const BRAND_COLORS: Record<string, string> = {
  'Wave Accounting': '#1a56db',
  'Zoho Invoice': '#e74c3c',
  'Create Receipt': 'var(--clay-600)',
  'FreshBooks': '#00b300',
  'Xero': '#13b5ea',
  'QuickBooks Online': '#2ca01c',
  'MakeReceipt': '#9b59b6',
  'PayPal Invoicing': '#003087',
};

const SOV_COLORS = [
  '#b45309', '#dc2626', '#059669', '#2563eb', '#7c3aed', '#0891b2', '#d97706', '#be185d',
];

const SENTIMENT_COLORS: Record<string, string> = {
  high: '#059669',
  medium: '#d97706',
  low: '#dc2626',
};

/* ── Helpers ── */
function getFaviconUrl(domain: string): string {
  const clean = domain
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '')    // strip paths like /products/...
    .replace(/\s+/g, '')     // strip spaces e.g. "Big Commerce" -> "BigCommerce"
    .toLowerCase();
  // If no dot (brand name not domain), append .com as best guess
  const finalDomain = clean.includes('.') ? clean : `${clean}.com`;
  return `https://www.google.com/s2/favicons?domain=${finalDomain}&sz=32`;
}

function getBrandName(domain: string) {
  return domain.replace(/^www\./, '').split('.')[0].charAt(0).toUpperCase() + domain.replace(/^www\./, '').split('.')[0].slice(1);
}

function sentimentScore(s: { positive: number; neutral: number; negative: number }) {
  const total = s.positive + s.neutral + s.negative;
  if (total === 0) return 0;
  return Math.round(((s.positive * 1 + s.neutral * 0.5) / total) * 100);
}

function sentimentLevel(score: number): string {
  if (score >= 80) return 'high';
  if (score >= 50) return 'medium';
  return 'low';
}

/* ── Main Page ── */
interface SavedCompetitor {
  id: string;
  domain: string;
}

export default function VisibilityPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);

  // Competitor management
  const [showCompetitorPanel, setShowCompetitorPanel] = useState(false);
  const [savedCompetitors, setSavedCompetitors] = useState<SavedCompetitor[]>([]);
  const [newCompDomain, setNewCompDomain] = useState('');
  const [addingComp, setAddingComp] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [compError, setCompError] = useState('');

  // Filters
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedTopic, setSelectedTopic] = useState<string>('all');
  const [showPlatformDropdown, setShowPlatformDropdown] = useState(false);
  const [showTopicDropdown, setShowTopicDropdown] = useState(false);
  const platformRef = useRef<HTMLDivElement>(null);
  const topicRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (platformRef.current && !platformRef.current.contains(e.target as Node)) setShowPlatformDropdown(false);
      if (topicRef.current && !topicRef.current.contains(e.target as Node)) setShowTopicDropdown(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    fetchData();
    fetchCompetitors();
  }, []);

  const fetchData = async () => {
    try {
      const wsRes = await api.fetch('/api/workspace/check');
      const wsData = await wsRes.json();
      if (!wsData.hasWorkspace) { setLoading(false); return; }
      const res = await api.fetch('/api/dashboard/visibility');
      const data = await res.json();
      setReports(data.reports || []);
    } catch {} finally { setLoading(false); }
  };

  const fetchCompetitors = async () => {
    try {
      const res = await api.fetch('/api/workspace/competitors');
      const data = await res.json();
      setSavedCompetitors(data.competitors || []);
    } catch {}
  };

  const addCompetitor = async () => {
    if (!newCompDomain.trim()) return;
    const cleanedInput = newCompDomain.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!cleanedInput.includes('.')) {
      setCompError(`Please enter a domain like ${cleanedInput.toLowerCase()}.com, not a brand name`);
      return;
    }
    setAddingComp(true);
    setCompError('');
    try {
      const res = await api.fetch('/api/workspace/competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: newCompDomain.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCompError(data.error || 'Failed to add');
      } else {
        setSavedCompetitors((prev) => [...prev, data.competitor]);
        setNewCompDomain('');
      }
    } catch {
      setCompError('Failed to add competitor');
    } finally {
      setAddingComp(false);
    }
  };

  const removeCompetitor = async (id: string) => {
    setRemovingId(id);
    try {
      await api.fetch('/api/workspace/competitors', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      setSavedCompetitors((prev) => prev.filter((c) => c.id !== id));
    } catch {} finally {
      setRemovingId(null);
    }
  };

  const suggestCompetitors = async () => {
    setSuggesting(true);
    setCompError('');
    try {
      const wsRes = await api.fetch('/api/workspace/list');
      const wsData = await wsRes.json();
      const activeDomain = wsData.workspaces?.find((w: any) => w.id === wsData.activeWorkspaceId)?.domain;
      if (!activeDomain) { setCompError('No active workspace found'); setSuggesting(false); return; }
      const res = await api.fetch('/api/onboarding/suggest-competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: activeDomain }),
      });
      const data = await res.json();
      if (data.competitors?.length) {
        const existing = new Set(savedCompetitors.map((c) => c.domain.toLowerCase()));
        let added = 0;
        for (const domain of data.competitors) {
          if (!existing.has(domain.toLowerCase())) {
            const addRes = await api.fetch('/api/workspace/competitors', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ domain }),
            });
            if (addRes.ok) {
              const addData = await addRes.json();
              setSavedCompetitors((prev) => [...prev, addData.competitor]);
              existing.add(domain.toLowerCase());
              added++;
            }
          }
        }
        if (added === 0) setCompError('All suggested competitors already added');
      } else {
        setCompError(data.error || 'AI could not find competitors. Try adding manually.');
      }
    } catch {
      setCompError('Failed to get suggestions. Try adding manually.');
    } finally {
      setSuggesting(false);
    }
  };

  const latestReport = reports[0];
  const reportData = useMemo(() => {
    if (!latestReport?.reportJson) return null;
    try { return JSON.parse(latestReport.reportJson); } catch { return null; }
  }, [latestReport]);

  /* Available platforms from report data */
  const availablePlatforms = useMemo(() => {
    if (!reportData) return [];
    return reportData.llms_checked || [];
  }, [reportData]);

  /* Available topics/keywords from mentions */
  const availableTopics = useMemo(() => {
    if (!reportData?.mentions) return [];
    const kws = new Set<string>();
    reportData.mentions.forEach((m: any) => {
      if (m.keyword) kws.add(m.keyword.replace(/^\*+|\*+$/g, '').trim());
    });
    return Array.from(kws).sort();
  }, [reportData]);

  /* Platform icon helper */
  const platformIcon = (p: string) => {
    const lower = p.toLowerCase();
    if (lower.includes('chatgpt') || lower.includes('openai')) return '/icons/openai.svg';
    if (lower.includes('gemini') || lower.includes('google')) return '/icons/gemini.svg';
    if (lower.includes('perplexity')) return '/icons/perplexity.svg';
    if (lower.includes('claude') || lower.includes('anthropic')) return '/icons/claude.svg';
    if (lower.includes('copilot') || lower.includes('bing')) return '/icons/copilot.svg';
    if (lower.includes('deepseek')) return '/icons/deepseek.svg';
    return null;
  };

  /* Trend data for the line chart */
  const trendData = useMemo(
    () =>
      reports
        .filter((r) => r.visibilityScore !== null)
        .map((r) => ({
          date: new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          score: r.visibilityScore!,
        }))
        .reverse(),
    [reports]
  );

  /* Competitor data */
  const competitors = useMemo((): DomainScore[] => {
    if (!reportData?.domain_scores) return [];
    return Object.entries(reportData.domain_scores)
      .map(([domain, scores]: [string, any]) => ({
        domain,
        isPrimary: reportData.domains?.[0] === domain,
        visibilityScore: scores.visibility_score ?? 0,
        presenceRate: scores.presence_rate ?? 0,
        shareOfVoice: scores.share_of_voice ?? 0,
        totalMentions: scores.total_mentions ?? 0,
        avgRank: scores.average_rank ?? 0,
        sentiment: scores.sentiment ?? { positive: 0, neutral: 0, negative: 0 },
        perLlm: scores.per_llm ?? {},
        position: scores.position ?? { top: 0, middle: 0, bottom: 0 },
        usage: scores.usage ?? { used: 0, cited: 0 },
      }))
      .sort((a, b) => b.visibilityScore - a.visibilityScore);
  }, [reportData]);

  /* Previous report for change calculation */
  const prevReportData = useMemo(() => {
    const prev = reports.find((r, i) => i > 0 && r.reportJson && r.visibilityScore !== null);
    if (!prev?.reportJson) return null;
    try { return JSON.parse(prev.reportJson); } catch { return null; }
  }, [reports]);

  const prevCompetitors = useMemo((): Record<string, number> => {
    if (!prevReportData?.domain_scores) return {};
    const map: Record<string, number> = {};
    Object.entries(prevReportData.domain_scores).forEach(([domain, scores]: [string, any]) => {
      map[domain] = scores.visibility_score ?? 0;
    });
    return map;
  }, [prevReportData]);

  /* Share of Voice bar chart data */
  const sovBarData = useMemo(
    () =>
      competitors.slice(0, 7).map((c, i) => ({
        name: getBrandName(c.domain),
        share: c.shareOfVoice,
        domain: c.domain,
        isPrimary: c.isPrimary,
        color: SOV_COLORS[i % SOV_COLORS.length],
        favicon: getFaviconUrl(c.domain),
      })),
    [competitors]
  );

  /* Source domains data */
  const sourceDomains = useMemo((): SourceDomain[] => {
    if (!reportData?.source_domains) return [];
    const mentions = reportData.mentions || [];
    const domainMap: Record<string, { count: number; models: Set<string>; citations: number[]; isPrimary: boolean; isCompetitor: boolean; articleTypes: Set<string> }> = {};

    // Build from mentions
    mentions.forEach((m: any) => {
      const srcs = m.source_domains || [];
      const models = m.llm || '';
      srcs.forEach((sd: string) => {
        if (!domainMap[sd]) {
          domainMap[sd] = {
            count: 0,
            models: new Set(),
            citations: [],
            isPrimary: sd.toLowerCase().includes(reportData.domains?.[0]?.toLowerCase()?.split('.')[0] || '___'),
            isCompetitor: reportData.domains?.some((d: string, i: number) => i > 0 && sd.toLowerCase().includes(d.toLowerCase().split('.')[0])),
            articleTypes: new Set(),
          };
        }
        domainMap[sd].count++;
        if (models) domainMap[sd].models.add(models);
      });
    });

    return Object.entries(domainMap)
      .map(([domain, data]) => ({
        domain,
        count: data.count,
        models: Array.from(data.models),
        avgCitations: data.count > 0 ? Math.round((data.count / mentions.length) * 100) / 10 : 0,
        isPrimary: data.isPrimary,
        isCompetitor: data.isCompetitor,
        articleTypes: Array.from(data.articleTypes),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [reportData]);

  /* Source domain category breakdown for pie chart */
  const sourceCategoryData = useMemo(() => {
    if (sourceDomains.length === 0) return [];
    let competitorCount = 0;
    let nonCompetitorCount = 0;
    let youCount = 0;
    sourceDomains.forEach((sd) => {
      if (sd.isPrimary) youCount += sd.count;
      else if (sd.isCompetitor) competitorCount += sd.count;
      else nonCompetitorCount += sd.count;
    });
    return [
      { name: 'Competitor', value: competitorCount, color: '#b45309' },
      { name: 'Non-Competitor', value: nonCompetitorCount, color: '#6b7280' },
      { name: 'You', value: youCount, color: '#dc2626' },
    ].filter((d) => d.value > 0);
  }, [sourceDomains]);

  const totalSourceCount = sourceCategoryData.reduce((a, b) => a + b.value, 0);

  /* ── Loading state ── */
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <div className="skeleton h-5 w-40 mb-3" />
              <div className="skeleton h-8 w-24 mb-4" />
              <div className="skeleton h-48 w-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ── Empty state ── */
  if (!latestReport) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Eye className="w-12 h-12 text-[var(--clay-300)] mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-[var(--clay-800)] mb-2">No scan data yet</h2>
          <p className="text-[var(--clay-500)] mb-4">Your first scan is being generated. Check back in a few minutes.</p>
          <button onClick={fetchData} className="bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)]">
            Refresh
          </button>
        </div>
      </div>
    );
  }

  const prevReport = reports.find((r, i) => i > 0 && r.visibilityScore !== null);
  const scoreDiff = prevReport?.visibilityScore && latestReport.visibilityScore
    ? latestReport.visibilityScore - prevReport.visibilityScore
    : null;

  const myDomain = competitors.find((c) => c.isPrimary);
  const myRank = competitors.findIndex((c) => c.isPrimary) + 1;

  return (
    <div className="space-y-6">
      {/* ═══ Filter Bar ═══ */}
      <div className="flex items-center gap-3 flex-wrap">
        {/* Platform Dropdown */}
        <div className="relative" ref={platformRef}>
          <button
            onClick={() => { setShowPlatformDropdown(!showPlatformDropdown); setShowTopicDropdown(false); }}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors',
              selectedPlatform !== 'all'
                ? 'bg-[var(--clay-600)] text-white border-[var(--clay-600)]'
                : 'bg-white text-[var(--clay-700)] border-[var(--clay-200)] hover:bg-[var(--clay-50)]'
            )}
          >
            <Cpu className="w-4 h-4" />
            {selectedPlatform === 'all' ? 'All Platforms' : selectedPlatform}
            <ChevronDown className={clsx('w-3.5 h-3.5 transition-transform', showPlatformDropdown && 'rotate-180')} />
          </button>
          {showPlatformDropdown && (
            <div className="absolute top-full left-0 mt-1 w-56 bg-white border border-[var(--clay-200)] rounded-xl shadow-lg z-40 overflow-hidden">
              <div className="py-1">
                <button
                  onClick={() => { setSelectedPlatform('all'); setShowPlatformDropdown(false); }}
                  className={clsx('w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--clay-50)] transition-colors flex items-center gap-3', selectedPlatform === 'all' && 'font-semibold text-[var(--clay-900)]')}
                >
                  <span className="w-5 h-5 rounded-full bg-[var(--clay-100)] flex items-center justify-center text-[10px] font-bold text-[var(--clay-500)]">A</span>
                  All Platforms
                </button>
                {availablePlatforms.map((p: string) => (
                  <button
                    key={p}
                    onClick={() => { setSelectedPlatform(p); setShowPlatformDropdown(false); }}
                    className={clsx('w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--clay-50)] transition-colors flex items-center gap-3', selectedPlatform === p && 'font-semibold text-[var(--clay-900)]')}
                  >
                    <span className="w-5 h-5 rounded-full bg-[var(--clay-100)] flex items-center justify-center text-[10px] font-bold text-[var(--clay-500)]">{p.charAt(0)}</span>
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Topics Dropdown */}
        <div className="relative" ref={topicRef}>
          <button
            onClick={() => { setShowTopicDropdown(!showTopicDropdown); setShowPlatformDropdown(false); }}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors',
              selectedTopic !== 'all'
                ? 'bg-[var(--clay-600)] text-white border-[var(--clay-600)]'
                : 'bg-white text-[var(--clay-700)] border-[var(--clay-200)] hover:bg-[var(--clay-50)]'
            )}
          >
            <Filter className="w-4 h-4" />
            {selectedTopic === 'all' ? 'All Topics' : (selectedTopic.length > 25 ? selectedTopic.slice(0, 25) + '...' : selectedTopic)}
            <ChevronDown className={clsx('w-3.5 h-3.5 transition-transform', showTopicDropdown && 'rotate-180')} />
          </button>
          {showTopicDropdown && (
            <div className="absolute top-full left-0 mt-1 w-80 bg-white border border-[var(--clay-200)] rounded-xl shadow-lg z-40 overflow-hidden">
              <div className="py-1 max-h-72 overflow-y-auto">
                <button
                  onClick={() => { setSelectedTopic('all'); setShowTopicDropdown(false); }}
                  className={clsx('w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--clay-50)] transition-colors', selectedTopic === 'all' && 'font-semibold text-[var(--clay-900)]')}
                >
                  All Topics
                </button>
                {availableTopics.map((t: string) => (
                  <button
                    key={t}
                    onClick={() => { setSelectedTopic(t); setShowTopicDropdown(false); }}
                    className={clsx('w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--clay-50)] transition-colors truncate', selectedTopic === t && 'font-semibold text-[var(--clay-900)]')}
                  >
                    {t}
                  </button>
                ))}
                {availableTopics.length === 0 && (
                  <div className="px-4 py-3 text-xs text-[var(--clay-400)]">No topics available. Run a scan first.</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Active filter badges */}
        {(selectedPlatform !== 'all' || selectedTopic !== 'all') && (
          <button
            onClick={() => { setSelectedPlatform('all'); setSelectedTopic('all'); }}
            className="flex items-center gap-1.5 px-3 py-2 text-xs text-[var(--clay-500)] hover:text-[var(--clay-700)] transition-colors"
          >
            <X className="w-3 h-3" />
            Clear filters
          </button>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Competitors button */}
        <button
          onClick={() => setShowCompetitorPanel(true)}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-[var(--clay-200)] rounded-lg text-sm font-medium text-[var(--clay-700)] hover:bg-[var(--clay-50)] transition-colors"
        >
          <Users className="w-4 h-4" />
          Competitors{savedCompetitors.length > 0 && ` (${savedCompetitors.length})`}
        </button>
      </div>

      {savedCompetitors.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-amber-600" />
            <div>
              <p className="text-sm font-medium text-amber-900">No competitors added</p>
              <p className="text-xs text-amber-700">Add competitors to see industry rankings, share of voice, and comparative analysis.</p>
            </div>
          </div>
          <button
            onClick={() => setShowCompetitorPanel(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Competitors
          </button>
        </div>
      )}

      {/* ═══ Competitor Management Panel (Modal) ═══ */}
      {showCompetitorPanel && (
        <>
          <div className="fixed inset-0 bg-black/30 z-50" onClick={() => setShowCompetitorPanel(false)} />
          <div className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-white z-50 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-[var(--clay-200)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--clay-900)]">Manage Competitors</h2>
                <p className="text-xs text-[var(--clay-500)] mt-0.5">Add competitor domains to compare against. Run a new scan after adding.</p>
              </div>
              <button onClick={() => setShowCompetitorPanel(false)} className="text-[var(--clay-400)] hover:text-[var(--clay-600)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {/* Add competitor input */}
              <div className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={newCompDomain}
                  onChange={(e) => { setNewCompDomain(e.target.value); setCompError(''); }}
                  onKeyDown={(e) => e.key === 'Enter' && addCompetitor()}
                  placeholder="competitor.com"
                  className="flex-1 px-3 py-2.5 text-sm border border-[var(--clay-200)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent"
                />
                <button
                  onClick={addCompetitor}
                  disabled={addingComp || !newCompDomain.trim()}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-[var(--clay-600)] text-white text-sm font-medium rounded-lg hover:bg-[var(--clay-700)] disabled:opacity-50 transition-colors"
                >
                  {addingComp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Add
                </button>
              </div>
              {compError && <p className="text-xs text-red-500 mb-3">{compError}</p>}

              {/* AI Suggest button */}
              <button
                onClick={suggestCompetitors}
                disabled={suggesting}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 mb-5 bg-[var(--clay-50)] border border-[var(--clay-200)] text-sm font-medium text-[var(--clay-700)] rounded-lg hover:bg-[var(--clay-100)] disabled:opacity-50 transition-colors"
              >
                {suggesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                {suggesting ? 'Finding competitors...' : 'AI Suggest Competitors'}
              </button>

              {/* Competitor list */}
              <div className="space-y-2">
                {savedCompetitors.length === 0 ? (
                  <div className="text-center py-8 text-[var(--clay-400)]">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">No competitors yet</p>
                    <p className="text-xs mt-1">Add domains above or use AI suggest</p>
                  </div>
                ) : (
                  savedCompetitors.map((comp) => (
                    <div key={comp.id} className="flex items-center justify-between p-3 bg-[var(--clay-50)] rounded-lg">
                      <div className="flex items-center gap-3">
                        <img src={getFaviconUrl(comp.domain)} alt="" className="w-5 h-5 rounded" />
                        <span className="text-sm font-medium text-[var(--clay-800)]">{comp.domain}</span>
                      </div>
                      <button
                        onClick={() => removeCompetitor(comp.id)}
                        disabled={removingId === comp.id}
                        className="text-[var(--clay-400)] hover:text-red-500 disabled:opacity-50 transition-colors"
                      >
                        {removingId === comp.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Footer with hint */}
            <div className="p-4 border-t border-[var(--clay-200)] bg-[var(--clay-50)]">
              <p className="text-xs text-[var(--clay-500)] text-center">
                After adding competitors, click <strong>New Scan</strong> in the top bar to generate a comparative report.
              </p>
            </div>
          </div>
        </>
      )}

      {/* ═══ ROW 1: Visibility Score + Industry Ranking ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI Visibility Score */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-semibold text-[var(--clay-800)]">AI Visibility Score</h3>
            <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-3">How often your brand appears in AI responses</p>
          <div className="flex items-baseline gap-3 mb-4">
            <span className="text-3xl font-bold text-[var(--clay-900)]">
              {latestReport.visibilityScore?.toFixed(1) ?? '0'}%
            </span>
            {scoreDiff !== null && (
              <span className={clsx('flex items-center gap-0.5 text-sm font-medium',
                scoreDiff > 0 ? 'text-green-600' : scoreDiff < 0 ? 'text-red-500' : 'text-[var(--clay-400)]'
              )}>
                {scoreDiff > 0 ? '+' : ''}{scoreDiff.toFixed(1)}% vs last scan
              </span>
            )}
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                <Tooltip
                  contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 13 }}
                  formatter={(value: any) => [`${value}%`, 'Score']}
                />
                <Line type="monotone" dataKey="score" stroke="#b45309" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Industry Ranking */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--clay-800)]">Industry Ranking</h3>
              <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
            </div>
            {myRank > 0 && (
              <span className="text-xs text-[var(--clay-500)] flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> #{myRank}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-1">Brands with highest visibility</p>
          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-2xl font-bold text-[var(--clay-900)]">
              {myDomain?.visibilityScore ?? latestReport.visibilityScore?.toFixed(1) ?? '0'}%
            </span>
            <span className="text-xs text-[var(--clay-500)]">Average visibility score over the last 7 days</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[var(--clay-500)] border-b border-[var(--clay-100)]">
                  <th className="pb-2 font-medium text-xs w-8">#</th>
                  <th className="pb-2 font-medium text-xs">BRAND</th>
                  <th className="pb-2 font-medium text-xs text-right">MENTIONS</th>
                  <th className="pb-2 font-medium text-xs text-right">POSITION</th>
                  <th className="pb-2 font-medium text-xs text-right">CHANGE</th>
                  <th className="pb-2 font-medium text-xs text-right">VISIBILITY</th>
                </tr>
              </thead>
              <tbody>
                {competitors.slice(0, 7).map((c, i) => {
                  const change = prevCompetitors[c.domain] !== undefined
                    ? c.visibilityScore - prevCompetitors[c.domain]
                    : null;
                  return (
                    <tr key={c.domain} className={clsx('border-b border-[var(--clay-50)]', c.isPrimary && 'bg-amber-50/50')}>
                      <td className="py-2.5 text-[var(--clay-500)] text-xs">{i + 1}</td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          <img src={getFaviconUrl(c.domain)} alt="" className="w-5 h-5 rounded" />
                          <span className="font-medium text-[var(--clay-800)] text-sm truncate max-w-[120px]">
                            {getBrandName(c.domain)}
                          </span>
                          {c.isPrimary && (
                            <span className="text-[10px] bg-[var(--clay-100)] text-[var(--clay-600)] px-1.5 py-0.5 rounded font-medium">YOU</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 text-right text-[var(--clay-700)] text-sm">{c.totalMentions}</td>
                      <td className="py-2.5 text-right text-[var(--clay-700)] text-sm">{c.avgRank.toFixed(1)}</td>
                      <td className="py-2.5 text-right text-sm">
                        {change !== null ? (
                          <span className={clsx('font-medium', change > 0 ? 'text-green-600' : change < 0 ? 'text-red-500' : 'text-[var(--clay-400)]')}>
                            {change > 0 ? '+' : ''}{change.toFixed(1)}%
                          </span>
                        ) : <span className="text-[var(--clay-300)]">—</span>}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-[var(--clay-800)] text-sm">{c.visibilityScore.toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ═══ ROW 2: Share of Voice Chart + Ranking ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Share of Voice bar chart */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-semibold text-[var(--clay-800)]">Share of Voice</h3>
            <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-2">Mentions of your brand in AI-generated answers in relation to competitors.</p>
          <div className="flex items-baseline gap-3 mb-4">
            <span className="text-2xl font-bold text-[var(--clay-900)]">
              {myDomain?.shareOfVoice.toFixed(1) ?? latestReport.shareOfVoice?.toFixed(1) ?? '0'}%
            </span>
            {scoreDiff !== null && (
              <span className={clsx('text-sm font-medium', scoreDiff > 0 ? 'text-green-600' : scoreDiff < 0 ? 'text-red-500' : 'text-[var(--clay-400)]')}>
                {scoreDiff > 0 ? '+' : ''}{scoreDiff.toFixed(1)}% vs yesterday
              </span>
            )}
          </div>

          {sovBarData.length > 0 ? (
            <>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sovBarData} barCategoryGap="20%">
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                    <Tooltip
                      contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 13 }}
                      formatter={(value: any) => [`${value.toFixed(1)}%`, 'Share']}
                    />
                    <Bar dataKey="share" radius={[4, 4, 0, 0]}>
                      {sovBarData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="flex flex-wrap gap-3 mt-3">
                {sovBarData.slice(0, 5).map((d) => (
                  <div key={d.domain} className="flex items-center gap-1.5 text-xs text-[var(--clay-500)]">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                    {d.name} {d.share.toFixed(0)}%
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="h-56 flex items-center justify-center text-[var(--clay-400)] text-sm">No data available</div>
          )}
        </div>

        {/* Share of Voice Ranking */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-semibold text-[var(--clay-800)]">Share of Voice Ranking</h3>
            <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-1">Brands with highest share of voice</p>
          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-2xl font-bold text-[var(--clay-900)]">
              {myDomain?.shareOfVoice.toFixed(1) ?? '0'}%
            </span>
            <span className="text-xs text-[var(--clay-500)]">Average share of voice over the last 7 days</span>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[var(--clay-500)] border-b border-[var(--clay-100)]">
                <th className="pb-2 font-medium text-xs w-8">#</th>
                <th className="pb-2 font-medium text-xs">BRAND</th>
                <th className="pb-2 font-medium text-xs text-right">SENTIMENT</th>
                <th className="pb-2 font-medium text-xs text-right">SHARE</th>
              </tr>
            </thead>
            <tbody>
              {competitors.slice(0, 7).map((c, i) => {
                const sScore = sentimentScore(c.sentiment);
                const sLevel = sentimentLevel(sScore);
                return (
                  <tr key={c.domain} className={clsx('border-b border-[var(--clay-50)]', c.isPrimary && 'bg-amber-50/50')}>
                    <td className="py-2.5 text-[var(--clay-500)] text-xs">{i + 1}</td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <img src={getFaviconUrl(c.domain)} alt="" className="w-5 h-5 rounded" />
                        <span className="font-medium text-[var(--clay-800)] text-sm">{getBrandName(c.domain)}</span>
                        {c.isPrimary && (
                          <span className="text-[10px] bg-[var(--clay-100)] text-[var(--clay-600)] px-1.5 py-0.5 rounded font-medium">YOU</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      <span className={clsx(
                        'inline-flex items-center justify-center w-10 py-0.5 rounded-full text-xs font-semibold text-white',
                        sLevel === 'high' ? 'bg-green-500' : sLevel === 'medium' ? 'bg-amber-500' : 'bg-red-500'
                      )}>
                        {sScore}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-semibold text-[var(--clay-800)] text-sm">{c.shareOfVoice.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ═══ ROW 3: Source Domains ═══ */}
      {sourceDomains.length > 0 && (
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-[var(--clay-800)]">Source Domains</h3>
                <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
              </div>
              <p className="text-xs text-[var(--clay-500)] mt-0.5">Domains most frequently cited in AI responses for your tracked queries.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Domain table */}
            <div className="lg:col-span-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[var(--clay-500)] border-b border-[var(--clay-100)]">
                    <th className="pb-2 font-medium text-xs">Domain</th>
                    <th className="pb-2 font-medium text-xs">Models</th>
                    <th className="pb-2 font-medium text-xs text-right">Usage</th>
                    <th className="pb-2 font-medium text-xs text-right">Avg. Citations</th>
                  </tr>
                </thead>
                <tbody>
                  {sourceDomains.map((sd) => {
                    const totalMentions = reportData?.mentions?.length || 1;
                    const usagePct = ((sd.count / totalMentions) * 100).toFixed(1);
                    return (
                      <tr key={sd.domain} className="border-b border-[var(--clay-50)]">
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <img src={getFaviconUrl(sd.domain)} alt="" className="w-4 h-4 rounded" />
                            <span className="font-medium text-[var(--clay-800)] text-sm">{sd.domain}</span>
                            <ExternalLink className="w-3 h-3 text-[var(--clay-400)]" />
                            {sd.isPrimary && (
                              <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded font-medium">You</span>
                            )}
                            {sd.isCompetitor && !sd.isPrimary && (
                              <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-medium">Competitor</span>
                            )}
                          </div>
                          <div className="text-[10px] text-[var(--clay-400)] mt-0.5 ml-6">
                            {usagePct}% of sources
                          </div>
                        </td>
                        <td className="py-2.5">
                          <div className="flex gap-1">
                            {sd.models.slice(0, 3).map((m) => (
                              <span key={m} className="w-5 h-5 rounded bg-[var(--clay-100)] flex items-center justify-center text-[8px] font-bold text-[var(--clay-500)]" title={m}>
                                {m.charAt(0)}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 text-right text-[var(--clay-700)]">{usagePct}%</td>
                        <td className="py-2.5 text-right text-[var(--clay-700)]">{sd.avgCitations.toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Source Types donut */}
            <div>
              <div className="h-48 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sourceCategoryData}
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={2}
                      dataKey="value"
                    >
                      {sourceCategoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-[var(--clay-800)]">{totalSourceCount}</div>
                    <div className="text-[10px] text-[var(--clay-500)]">Domains</div>
                  </div>
                </div>
              </div>
              <div className="space-y-2 mt-2">
                {sourceCategoryData.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                      <span className="text-[var(--clay-700)]">{d.name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[var(--clay-500)]">{totalSourceCount > 0 ? ((d.value / totalSourceCount) * 100).toFixed(1) : 0}%</span>
                      <span className="text-[var(--clay-700)] font-medium w-6 text-right">{d.value}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ ROW 4: Mentions by AI Engine ═══ */}
      {competitors.length > 0 && Object.keys(competitors[0].perLlm).length > 0 && (
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-4">
            <h3 className="text-base font-semibold text-[var(--clay-800)]">Mentions by AI Engine</h3>
            <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={competitors.map((c) => ({
                name: getBrandName(c.domain),
                ...c.perLlm,
              }))}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: 'white', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 13 }} />
                {Object.keys(competitors[0].perLlm).map((llm, i) => (
                  <Bar key={llm} dataKey={llm} fill={SOV_COLORS[i % SOV_COLORS.length]} radius={[4, 4, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
