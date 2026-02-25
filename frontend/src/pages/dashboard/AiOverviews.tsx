import { useEffect, useState, useRef, useCallback } from 'react';
import {
  Sparkles,
  Globe,
  CheckCircle2,
  XCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Eye,
  Loader2,
  Search,
  Link2,
  Minus,
  TrendingUp,
  Target,
  Zap,
  ArrowUpRight,
  Filter,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../api';

interface GscQuery {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface AioResult {
  keyword: string;
  hasAiOverview: boolean;
  snippet: string | null;
  citedDomains: string[];
  primaryCited: boolean;
}

interface AioSummary {
  totalChecked: number;
  keywordsWithAio: number;
  aioRate: number;
  primaryDomain: string;
  primaryCited: number;
  primaryPresenceRate: number;
}

interface PollResponse {
  status: 'idle' | 'running' | 'completed' | 'failed';
  progress: { completed: number; total: number };
  summary?: AioSummary;
  results: AioResult[];
}

interface DashboardData {
  hasData: boolean;
  scanDate: string | null;
  summary: {
    totalKeywords: number;
    keywordsWithAio: number;
    aioRate: number;
    primaryDomain: string;
    primaryCited: number;
    primaryPresenceRate: number;
  } | null;
  keywords: AioResult[];
  competitorComparison: { domain: string; citedCount: number; totalAio: number; rate: number }[];
}

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
  return n.toString();
}

type SortField = 'query' | 'clicks' | 'impressions';
type SortDir = 'asc' | 'desc';
type FilterType = 'all' | 'cited' | 'not_cited';

export default function AiOverviewsPage() {
  const [gscQueries, setGscQueries] = useState<GscQuery[]>([]);
  const [gscLoading, setGscLoading] = useState(true);
  const [gscError, setGscError] = useState<string | null>(null);
  const [gscErrorCode, setGscErrorCode] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<'idle' | 'running' | 'completed' | 'failed'>('idle');
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [aioResults, setAioResults] = useState<Map<string, AioResult>>(new Map());
  const [summary, setSummary] = useState<AioSummary | null>(null);
  const [existingAioMap, setExistingAioMap] = useState<Map<string, AioResult>>(new Map());

  const [expandedKeyword, setExpandedKeyword] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>('all');
  const [sortField, setSortField] = useState<SortField>('clicks');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [searchTerm, setSearchTerm] = useState('');

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    loadGscQueries();
    loadExistingAioData();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const loadGscQueries = async () => {
    setGscLoading(true);
    try {
      const res = await api.fetch('/api/aio/queries');
      if (!res.ok) {
        const data = await res.json();
        setGscError(data.error || 'Failed to fetch queries');
        setGscErrorCode(data.code || null);
        return;
      }
      const data = await res.json();
      setGscQueries(data.queries || []);
    } catch {
      setGscError('Failed to fetch GSC queries');
    } finally {
      setGscLoading(false);
    }
  };

  const loadExistingAioData = async () => {
    try {
      const res = await api.fetch('/api/dashboard/ai-overviews');
      if (res.ok) {
        const data: DashboardData = await res.json();
        if (data.hasData && data.keywords.length > 0) {
          const map = new Map<string, AioResult>();
          for (const kw of data.keywords) {
            map.set(kw.keyword.toLowerCase(), kw);
          }
          setExistingAioMap(map);
          if (data.summary) {
            setSummary({
              totalChecked: data.summary.totalKeywords,
              keywordsWithAio: data.summary.keywordsWithAio,
              aioRate: data.summary.aioRate,
              primaryDomain: data.summary.primaryDomain,
              primaryCited: data.summary.primaryCited,
              primaryPresenceRate: data.summary.primaryPresenceRate,
            });
          }
        }
      }
    } catch {}
  };

  const getAioStatus = useCallback((query: string): AioResult | null => {
    return aioResults.get(query.toLowerCase()) || existingAioMap.get(query.toLowerCase()) || null;
  }, [aioResults, existingAioMap]);

  const startScan = useCallback(async () => {
    if (gscQueries.length === 0) return;

    setIsScanning(true);
    setScanStatus('running');
    setAioResults(new Map());
    setSummary(null);

    try {
      const keywords = gscQueries.map((q) => q.query);
      const res = await api.fetch('/api/aio/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords }),
      });
      const data = await res.json();

      if (data.status === 'running' || data.status === 'started') {
        setProgress({ completed: data.progress.completed, total: data.progress.total || keywords.length });
        startPolling();
      }
    } catch (err) {
      console.error('Failed to start AIO scan:', err);
      setIsScanning(false);
      setScanStatus('failed');
    }
  }, [gscQueries]);

  const startPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);

    pollRef.current = setInterval(async () => {
      try {
        const res = await api.fetch('/api/aio/scan');
        if (!res.ok) return;
        const data: PollResponse = await res.json();

        setProgress(data.progress);
        setScanStatus(data.status);

        if (data.results.length > 0) {
          const newMap = new Map<string, AioResult>();
          for (const r of data.results) {
            newMap.set(r.keyword.toLowerCase(), r);
          }
          setAioResults(newMap);
        }

        if (data.summary) setSummary(data.summary);

        if (data.status === 'completed' || data.status === 'failed') {
          setIsScanning(false);
          if (pollRef.current) {
            clearInterval(pollRef.current);
            pollRef.current = null;
          }
          if (data.status === 'completed') {
            setTimeout(() => loadExistingAioData(), 1000);
          }
        }
      } catch {}
    }, 3000);
  }, []);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const getAioSortValue = (query: string): number => {
    const status = getAioStatus(query);
    if (!status) return 0;
    if (!status.hasAiOverview) return 1;
    if (status.primaryCited) return 3;
    return 2;
  };

  const sortedQueries = [...gscQueries].sort((a, b) => {
    let cmp = 0;
    switch (sortField) {
      case 'query': cmp = a.query.localeCompare(b.query); break;
      case 'clicks': cmp = a.clicks - b.clicks; break;
      case 'impressions': cmp = a.impressions - b.impressions; break;
    }
    return sortDir === 'desc' ? -cmp : cmp;
  });

  const filteredQueries = sortedQueries.filter((q) => {
    // Search filter
    if (searchTerm && !q.query.toLowerCase().includes(searchTerm.toLowerCase())) return false;

    // Tab filter
    if (filter === 'all') return true;
    const status = getAioStatus(q.query);
    if (!status) return false;
    if (filter === 'cited') return status.hasAiOverview && status.primaryCited;
    if (filter === 'not_cited') return status.hasAiOverview && !status.primaryCited;
    return true;
  });

  const allAioStatuses = gscQueries.map((q) => getAioStatus(q.query)).filter(Boolean) as AioResult[];
  const checkedCount = allAioStatuses.length;
  const withAioCount = allAioStatuses.filter((s) => s.hasAiOverview).length;
  const citedCount = allAioStatuses.filter((s) => s.hasAiOverview && s.primaryCited).length;
  const notCitedCount = allAioStatuses.filter((s) => s.hasAiOverview && !s.primaryCited).length;

  const renderAioBadge = (query: string) => {
    const status = getAioStatus(query);
    if (!status) {
      if (isScanning) {
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--clay-50)] text-[var(--clay-400)] border border-[var(--clay-100)]">
            <Loader2 className="w-3 h-3 animate-spin" />
            Scanning
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--clay-50)] text-[var(--clay-300)] border border-[var(--clay-100)]">
          <Minus className="w-3 h-3" />
          Not checked
        </span>
      );
    }
    if (status.primaryCited) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200">
          <CheckCircle2 className="w-3 h-3" />
          Cited
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
        <AlertCircle className="w-3 h-3" />
        Not Cited
      </span>
    );
  };

  const SortIcon = ({ field }: { field: SortField }) => (
    <span className={clsx('ml-1 text-[10px]', sortField === field ? 'text-[var(--clay-700)]' : 'text-[var(--clay-300)]')}>
      {sortField === field ? (sortDir === 'desc' ? '▼' : '▲') : '↕'}
    </span>
  );

  // Loading state
  if (gscLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">AI Overviews</h1>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
              <div className="skeleton h-4 w-24 mb-3 rounded" />
              <div className="skeleton h-8 w-16 rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white rounded-xl border border-[var(--clay-200)] p-12">
          <div className="flex flex-col items-center justify-center gap-3 text-[var(--clay-400)]">
            <Loader2 className="w-6 h-6 animate-spin" />
            <span className="text-sm">Loading informational queries from Google Search Console...</span>
          </div>
        </div>
      </div>
    );
  }

  // GSC not connected
  if (gscErrorCode === 'gsc_not_connected' || gscErrorCode === 'no_site') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">AI Overviews</h1>
        </div>
        <div className="flex items-center justify-center h-72">
          <div className="text-center">
            <Link2 className="w-12 h-12 text-[var(--clay-300)] mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-[var(--clay-800)] mb-2">Connect Google Search Console</h2>
            <p className="text-[var(--clay-500)] mb-4 max-w-md">
              Connect GSC to discover which of your real search queries trigger AI Overviews.
            </p>
            <a
              href="/dashboard/traffic"
              className="inline-flex items-center gap-2 bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)] transition-colors"
            >
              Go to Traffic
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (gscError && !gscQueries.length) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">AI Overviews</h1>
        </div>
        <div className="flex items-center justify-center h-72">
          <div className="text-center">
            <AlertCircle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-[var(--clay-800)] mb-2">Error loading queries</h2>
            <p className="text-[var(--clay-500)] mb-4">{gscError}</p>
          </div>
        </div>
      </div>
    );
  }

  const progressPercent = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">AI Overviews</h1>
        </div>
        <button
          onClick={startScan}
          disabled={isScanning || gscQueries.length === 0}
          className={clsx(
            'flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all',
            isScanning
              ? 'bg-[var(--clay-100)] text-[var(--clay-500)] cursor-not-allowed'
              : 'bg-[var(--clay-800)] text-white hover:bg-[var(--clay-900)] shadow-sm'
          )}
        >
          {isScanning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Scanning... {progress.completed}/{progress.total}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Check AI Overviews
            </>
          )}
        </button>
      </div>

      {/* Scan Progress */}
      {isScanning && progress.total > 0 && (
        <div className="bg-gradient-to-r from-[var(--clay-800)] to-[var(--clay-700)] rounded-xl p-5 text-white">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-medium">Scanning for AI Overviews</div>
                <div className="text-xs text-white/60">Checking each query on Google...</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold">{progressPercent}%</div>
              <div className="text-xs text-white/60">{progress.completed} of {progress.total}</div>
            </div>
          </div>
          <div className="w-full bg-white/10 rounded-full h-1.5">
            <div
              className="bg-white h-1.5 rounded-full transition-all duration-700 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* KPI Cards */}
      {checkedCount > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-[var(--clay-500)]">Queries Checked</span>
              <div className="w-8 h-8 rounded-lg bg-[var(--clay-50)] flex items-center justify-center">
                <Eye className="w-4 h-4 text-[var(--clay-400)]" />
              </div>
            </div>
            <div className="text-2xl font-bold text-[var(--clay-900)]">{checkedCount}</div>
            <div className="text-xs text-[var(--clay-400)] mt-1">
              of {gscQueries.length} informational queries
            </div>
          </div>

          <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-[var(--clay-500)]">AI Overviews Found</span>
              <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-blue-500" />
              </div>
            </div>
            <div className="text-2xl font-bold text-[var(--clay-900)]">{withAioCount}</div>
            <div className="text-xs text-[var(--clay-400)] mt-1">
              {checkedCount > 0 ? Math.round((withAioCount / checkedCount) * 100) : 0}% of queries have AI Overviews
            </div>
          </div>

          <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-[var(--clay-500)]">You&apos;re Cited</span>
              <div className="w-8 h-8 rounded-lg bg-green-50 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4 text-green-500" />
              </div>
            </div>
            <div className="text-2xl font-bold text-green-600">{citedCount}</div>
            <div className="text-xs text-[var(--clay-400)] mt-1">
              {withAioCount > 0 ? Math.round((citedCount / withAioCount) * 100) : 0}% citation rate in AI Overviews
            </div>
          </div>

          <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-[var(--clay-500)]">Opportunities</span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center">
                <Target className="w-4 h-4 text-amber-500" />
              </div>
            </div>
            <div className="text-2xl font-bold text-amber-600">{notCitedCount}</div>
            <div className="text-xs text-[var(--clay-400)] mt-1">
              AI Overviews where you&apos;re not cited yet
            </div>
          </div>
        </div>
      )}

      {/* Empty state -- no queries */}
      {gscQueries.length === 0 && (
        <div className="bg-white rounded-xl border border-[var(--clay-200)] p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--clay-50)] flex items-center justify-center mb-4">
              <Search className="w-8 h-8 text-[var(--clay-300)]" />
            </div>
            <h2 className="text-lg font-semibold text-[var(--clay-800)] mb-2">No informational queries found</h2>
            <p className="text-sm text-[var(--clay-500)] max-w-md">
              No queries matching the informational intent filter were found in your GSC data for the last 90 days.
            </p>
          </div>
        </div>
      )}

      {/* Main Content -- Query Results */}
      {gscQueries.length > 0 && (
        <div className="bg-white rounded-xl border border-[var(--clay-200)]">
          {/* Toolbar */}
          <div className="p-4 border-b border-[var(--clay-100)]">
            <div className="flex items-center justify-between gap-4">
              {/* Search */}
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--clay-300)]" />
                <input
                  type="text"
                  placeholder="Search queries..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[var(--clay-200)] bg-[var(--clay-50)] focus:outline-none focus:border-[var(--clay-400)] focus:bg-white transition-colors placeholder:text-[var(--clay-300)]"
                />
              </div>

              {/* Filter tabs */}
              {checkedCount > 0 && (
                <div className="flex gap-1">
                  {([
                    { key: 'all' as FilterType, label: 'All', count: gscQueries.length },
                    { key: 'cited' as FilterType, label: 'Cited', count: citedCount },
                    { key: 'not_cited' as FilterType, label: 'Not Cited', count: notCitedCount },
                  ]).map((f) => (
                    <button
                      key={f.key}
                      onClick={() => setFilter(f.key)}
                      className={clsx(
                        'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                        filter === f.key
                          ? 'bg-[var(--clay-800)] text-white'
                          : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)] hover:text-[var(--clay-700)]'
                      )}
                    >
                      {f.label}
                      <span className={clsx(
                        'ml-1.5',
                        filter === f.key ? 'text-white/60' : 'text-[var(--clay-300)]'
                      )}>
                        {f.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Column headers */}
          <div className="grid grid-cols-[1fr_80px_100px] px-5 py-2.5 border-b border-[var(--clay-100)] bg-[var(--clay-50)]/50 text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">
            <button onClick={() => handleSort('query')} className="text-left hover:text-[var(--clay-700)] flex items-center">
              Query <SortIcon field="query" />
            </button>
            <button onClick={() => handleSort('clicks')} className="text-right hover:text-[var(--clay-700)] flex items-center justify-end">
              Clicks <SortIcon field="clicks" />
            </button>
            <button onClick={() => handleSort('impressions')} className="text-right hover:text-[var(--clay-700)] flex items-center justify-end">
              Impr. <SortIcon field="impressions" />
            </button>
          </div>

          {/* Rows */}
          <div className="divide-y divide-[var(--clay-100)]">
            {filteredQueries.length === 0 ? (
              <div className="p-12 text-center">
                <Filter className="w-8 h-8 text-[var(--clay-200)] mx-auto mb-3" />
                <p className="text-sm text-[var(--clay-400)]">No queries match this filter</p>
              </div>
            ) : (
              filteredQueries.map((q) => {
                const aioStatus = getAioStatus(q.query);
                const isExpanded = expandedKeyword === q.query;
                const hasDetails = aioStatus?.hasAiOverview;

                return (
                  <div key={q.query} className={clsx(isExpanded && 'bg-[var(--clay-50)]/30')}>
                    <button
                      onClick={() => hasDetails ? setExpandedKeyword(isExpanded ? null : q.query) : undefined}
                      className={clsx(
                        'w-full grid grid-cols-[1fr_80px_100px] px-5 py-3.5 text-left transition-colors',
                        hasDetails ? 'hover:bg-[var(--clay-50)] cursor-pointer' : 'cursor-default'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {hasDetails && (
                          <ChevronDown className={clsx(
                            'w-4 h-4 text-[var(--clay-300)] flex-shrink-0 transition-transform',
                            isExpanded && 'rotate-180'
                          )} />
                        )}
                        <span className="text-sm text-[var(--clay-800)] truncate">{q.query}</span>
                      </div>
                      <div className="text-sm text-[var(--clay-600)] text-right tabular-nums">{formatNumber(q.clicks)}</div>
                      <div className="text-sm text-[var(--clay-600)] text-right tabular-nums">{formatNumber(q.impressions)}</div>
                    </button>

                    {/* Expanded details */}
                    {isExpanded && aioStatus?.hasAiOverview && (
                      <div className="px-5 pb-4 pt-1 ml-10">
                        <div className="bg-white rounded-xl border border-[var(--clay-200)] p-4 space-y-3">
                          {/* AI Overview snippet */}
                          {aioStatus.snippet && (
                            <div>
                              <div className="flex items-center gap-1.5 mb-2">
                                <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                                <span className="text-xs font-semibold text-[var(--clay-600)] uppercase tracking-wider">AI Overview</span>
                              </div>
                              <p className="text-sm text-[var(--clay-700)] leading-relaxed bg-blue-50/50 rounded-lg p-3 border border-blue-100">
                                {aioStatus.snippet}
                              </p>
                            </div>
                          )}

                          {/* Cited domains */}
                          {aioStatus.citedDomains.length > 0 && (
                            <div>
                              <div className="text-xs font-semibold text-[var(--clay-600)] uppercase tracking-wider mb-2">
                                Sources Cited ({aioStatus.citedDomains.length})
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {aioStatus.citedDomains.map((d) => {
                                  const isPrimary = summary?.primaryDomain && d.includes(summary.primaryDomain.toLowerCase().replace(/^www\./, ''));
                                  return (
                                    <span
                                      key={d}
                                      className={clsx(
                                        'inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg font-medium',
                                        isPrimary
                                          ? 'bg-green-50 text-green-700 border border-green-200 ring-1 ring-green-100'
                                          : 'bg-[var(--clay-50)] text-[var(--clay-600)] border border-[var(--clay-200)]'
                                      )}
                                    >
                                      <Globe className="w-3 h-3" />
                                      {d}
                                      {isPrimary && (
                                        <CheckCircle2 className="w-3 h-3 text-green-500" />
                                      )}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex items-center gap-3 pt-1">
                            <a
                              href={`https://www.google.com/search?q=${encodeURIComponent(q.query)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs text-[var(--clay-500)] hover:text-[var(--clay-700)] font-medium transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" />
                              View on Google
                            </a>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer with count */}
          {filteredQueries.length > 0 && (
            <div className="px-5 py-3 border-t border-[var(--clay-100)] bg-[var(--clay-50)]/50">
              <p className="text-xs text-[var(--clay-400)]">
                Showing {filteredQueries.length} of {gscQueries.length} queries
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
