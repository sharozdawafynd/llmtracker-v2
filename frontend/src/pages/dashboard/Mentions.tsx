import { useEffect, useState, useMemo } from 'react';
import {
  MessageSquare,
  Search,
  ChevronDown,
  Hash,
  Award,
  Link2,
  Cpu,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Loader2,
  ExternalLink,
  Globe,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import clsx from 'clsx';
import { api } from '../../api';

// ─── Types ───────────────────────────────────────────────────────────────
interface MentionDetail {
  id: string;
  llm: string;
  domain: string;
  snippet: string | null;
  position: string | null;
  sentiment: string | null;
  usageType: string | null;
  rank: number | null;
  found: boolean;
}

interface PromptGroup {
  query: string;
  keyword: string;
  llms: string[];
  mentionCount: number;
  citationCount: number;
  avgPosition: number | null;
  competitors: string[];
  mentions: MentionDetail[];
}

interface Summary {
  totalMentions: number;
  avgPosition: number | null;
  citations: number;
  bestPlatform: string | null;
  prevTotalMentions: number | null;
  prevCitations: number | null;
  llmBreakdown: Record<string, number>;
}

interface TrendPoint {
  date: string;
  mentions: number;
  citations: number;
}

interface PositionRow {
  domain: string;
  isPrimary: boolean;
  totalMentions: number;
  positions: Record<string, number>;
}

interface ApiResponse {
  summary: Summary | null;
  trend: TrendPoint[];
  positionDistribution: PositionRow[];
  prompts: PromptGroup[];
  scanDate: string | null;
  domain: string;
}

// ─── Constants ───────────────────────────────────────────────────────────
const llmColors: Record<string, { bg: string; text: string; dot: string }> = {
  'ChatGPT-5.2': { bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
  'ChatGPT': { bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
  'Gemini Pro': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  'Gemini': { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  'Claude': { bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-500' },
  'Perplexity': { bg: 'bg-orange-50', text: 'text-orange-700', dot: 'bg-orange-500' },
};

const defaultLlmColor = { bg: 'bg-gray-50', text: 'text-gray-600', dot: 'bg-gray-400' };

function getLlmColor(llm: string) {
  return llmColors[llm] || defaultLlmColor;
}

const sentimentColors: Record<string, string> = {
  positive: 'bg-green-50 text-green-700',
  neutral: 'bg-gray-50 text-gray-600',
  negative: 'bg-red-50 text-red-600',
};

const tabs = [
  { key: 'all', label: 'All Mentions' },
  { key: 'citations', label: 'With Citations' },
  { key: 'gaps', label: 'Gap Analysis' },
];

// ─── Heatmap color util ──────────────────────────────────────────────────
function heatColor(value: number, max: number): string {
  if (value === 0 || max === 0) return 'bg-[var(--clay-50)]';
  const ratio = value / max;
  if (ratio >= 0.8) return 'bg-green-500 text-white';
  if (ratio >= 0.5) return 'bg-green-400 text-white';
  if (ratio >= 0.3) return 'bg-green-300 text-green-900';
  if (ratio > 0) return 'bg-green-100 text-green-800';
  return 'bg-[var(--clay-50)]';
}

// ─── Page Component ──────────────────────────────────────────────────────
export default function MentionsPage() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [expandedQuery, setExpandedQuery] = useState<string | null>(null);
  const [chartMode, setChartMode] = useState<'mentions' | 'citations'>('mentions');

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeTab !== 'all') params.set('filter', activeTab);
      const res = await api.fetch(`/api/dashboard/mentions?${params}`);
      const json = await res.json();
      setData(json);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const filteredPrompts = useMemo(() => {
    if (!data?.prompts) return [];
    if (!search) return data.prompts;
    const s = search.toLowerCase();
    return data.prompts.filter(
      (p) =>
        p.query.toLowerCase().includes(s) ||
        p.keyword.toLowerCase().includes(s) ||
        p.llms.some((l) => l.toLowerCase().includes(s))
    );
  }, [data?.prompts, search]);

  // Position distribution max value for heatmap scaling
  const posMax = useMemo(() => {
    if (!data?.positionDistribution) return 1;
    let max = 1;
    for (const row of data.positionDistribution) {
      for (const v of Object.values(row.positions)) {
        if (v > max) max = v;
      }
    }
    return max;
  }, [data?.positionDistribution]);

  const summary = data?.summary;

  // ─── Loading State ─────────────────────────────────────────────────────
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold text-[var(--clay-900)]">Mentions</h1>
            <p className="text-sm text-[var(--clay-500)] mt-0.5">Track your brand mentions across AI platforms</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
              <div className="skeleton h-4 w-24 mb-3 rounded" />
              <div className="skeleton h-8 w-16 mb-2 rounded" />
              <div className="skeleton h-3 w-20 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
            <div className="skeleton h-5 w-32 mb-4 rounded" />
            <div className="skeleton h-48 w-full rounded" />
          </div>
          <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
            <div className="skeleton h-5 w-40 mb-4 rounded" />
            <div className="skeleton h-48 w-full rounded" />
          </div>
        </div>
      </div>
    );
  }

  // ─── Empty State ───────────────────────────────────────────────────────
  if (!data?.summary) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">Mentions</h1>
          <p className="text-sm text-[var(--clay-500)] mt-0.5">Track your brand mentions across AI platforms</p>
        </div>
        <div className="bg-white rounded-xl border border-[var(--clay-200)] p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--clay-50)] flex items-center justify-center mb-4">
              <MessageSquare className="w-8 h-8 text-[var(--clay-300)]" />
            </div>
            <h2 className="text-lg font-semibold text-[var(--clay-800)] mb-2">No mentions yet</h2>
            <p className="text-sm text-[var(--clay-500)] max-w-md">
              Run a scan to discover how AI platforms mention your brand. Click &ldquo;New Scan&rdquo; in the top right to get started.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const s = summary!;
  const mentionDiff = s.prevTotalMentions !== null && s.prevTotalMentions !== undefined
    ? s.totalMentions - s.prevTotalMentions
    : null;
  const citationDiff = s.prevCitations !== null && s.prevCitations !== undefined
    ? s.citations - s.prevCitations
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">Mentions</h1>
          <p className="text-sm text-[var(--clay-500)] mt-0.5">
            Brand mentions across AI platforms
            {data.scanDate && (
              <span className="text-[var(--clay-300)]">
                {' '}· Last scan {new Date(data.scanDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Total Mentions"
          value={s.totalMentions}
          icon={MessageSquare}
          diff={mentionDiff}
          subtitle="found across AI engines"
        />
        <KPICard
          label="Avg Position"
          value={s.avgPosition !== null ? `#${s.avgPosition}` : '—'}
          icon={Hash}
          subtitle="average ranking position"
        />
        <KPICard
          label="Citations"
          value={s.citations}
          icon={Link2}
          diff={citationDiff}
          subtitle="times directly cited"
          accentColor="green"
        />
        <KPICard
          label="Best Platform"
          value={s.bestPlatform || '—'}
          icon={Cpu}
          subtitle={s.bestPlatform
            ? `${s.llmBreakdown[s.bestPlatform] || 0} mentions`
            : 'no data yet'}
          accentColor="blue"
        />
      </div>

      {/* Mentions Analytics — Two panels side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Mentions Over Time */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--clay-800)]">Mentions</h3>
              <p className="text-xs text-[var(--clay-400)] mt-0.5">Across scan history</p>
            </div>
            <div className="flex gap-1">
              {(['mentions', 'citations'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setChartMode(mode)}
                  className={clsx(
                    'px-3 py-1 rounded-lg text-xs font-medium transition-colors capitalize',
                    chartMode === mode
                      ? 'bg-[var(--clay-800)] text-white'
                      : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)]'
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          {data.trend.length > 1 ? (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--clay-100)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--clay-300)" />
                  <YAxis tick={{ fontSize: 11 }} stroke="var(--clay-300)" allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'white',
                      border: '1px solid var(--clay-200)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey={chartMode}
                    stroke="var(--clay-600)"
                    strokeWidth={2.5}
                    dot={{ fill: 'var(--clay-600)', r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-sm text-[var(--clay-400)]">
              {data.trend.length === 1 ? (
                <div className="text-center">
                  <div className="text-4xl font-bold text-[var(--clay-800)] mb-1">
                    {chartMode === 'mentions' ? data.trend[0].mentions : data.trend[0].citations}
                  </div>
                  <div className="text-xs text-[var(--clay-400)]">{chartMode} in latest scan</div>
                </div>
              ) : (
                'Run more scans to see trend data'
              )}
            </div>
          )}
        </div>

        {/* Right: Position Distribution Heatmap */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--clay-800)]">Position Distribution</h3>
              <p className="text-xs text-[var(--clay-400)] mt-0.5">Frequency of appearance at each position</p>
            </div>
          </div>
          {data.positionDistribution.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="text-left text-xs font-medium text-[var(--clay-500)] pb-2 pr-3">Brand</th>
                    {['1', '2', '3', '4', '5', '5+'].map((p) => (
                      <th key={p} className="text-center text-xs font-medium text-[var(--clay-500)] pb-2 w-12">{p}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.positionDistribution.slice(0, 6).map((row) => (
                    <tr key={row.domain}>
                      <td className="py-1.5 pr-3">
                        <div className="flex items-center gap-2">
                          <img
                            src={`https://www.google.com/s2/favicons?domain=${row.domain}&sz=32`}
                            alt=""
                            className="w-4 h-4 rounded"
                          />
                          <span className={clsx(
                            'text-xs truncate max-w-[120px]',
                            row.isPrimary ? 'font-semibold text-[var(--clay-800)]' : 'text-[var(--clay-600)]'
                          )}>
                            {row.domain.replace(/^www\./, '').split('.')[0].charAt(0).toUpperCase() +
                              row.domain.replace(/^www\./, '').split('.')[0].slice(1)}
                            {row.isPrimary && (
                              <span className="ml-1.5 text-[10px] bg-[var(--clay-100)] text-[var(--clay-600)] px-1.5 py-0.5 rounded">You</span>
                            )}
                          </span>
                        </div>
                      </td>
                      {['1', '2', '3', '4', '5', '5+'].map((p) => {
                        const val = row.positions[p] || 0;
                        return (
                          <td key={p} className="py-1.5">
                            <div className={clsx(
                              'w-10 h-8 mx-auto rounded flex items-center justify-center text-xs font-medium transition-colors',
                              heatColor(val, posMax)
                            )}>
                              {val > 0 ? `${Math.round((val / Math.max(row.totalMentions, 1)) * 100)}%` : '—'}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="h-52 flex items-center justify-center text-sm text-[var(--clay-400)]">
              No position data available
            </div>
          )}
        </div>
      </div>

      {/* All Mentions & Citations — Table Section */}
      <div className="bg-white rounded-xl border border-[var(--clay-200)]">
        {/* Table header with tabs and search */}
        <div className="p-4 border-b border-[var(--clay-100)]">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h3 className="text-base font-semibold text-[var(--clay-800)]">All Mentions & Citations</h3>
              <p className="text-xs text-[var(--clay-400)] mt-0.5">All prompts where your brand is mentioned across AI platforms</p>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--clay-300)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search prompts..."
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-[var(--clay-200)] bg-[var(--clay-50)] focus:outline-none focus:border-[var(--clay-400)] focus:bg-white transition-colors placeholder:text-[var(--clay-300)] w-56"
              />
            </div>
          </div>
          <div className="flex gap-1 mt-3">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                  activeTab === tab.key
                    ? 'bg-[var(--clay-800)] text-white'
                    : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)] hover:text-[var(--clay-700)]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table column headers */}
        <div className="grid grid-cols-[1fr_140px_80px_80px_80px_100px] px-5 py-2.5 border-b border-[var(--clay-100)] bg-[var(--clay-50)]/50 text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">
          <div>Prompt</div>
          <div>Mentioned On</div>
          <div className="text-right">Mentions</div>
          <div className="text-right">Citations</div>
          <div className="text-right">Avg Pos.</div>
          <div className="text-right">Competitors</div>
        </div>

        {/* Table rows */}
        <div className="divide-y divide-[var(--clay-100)]">
          {loading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-[var(--clay-400)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">Loading...</span>
            </div>
          ) : filteredPrompts.length === 0 ? (
            <div className="p-12 text-center">
              <MessageSquare className="w-8 h-8 text-[var(--clay-200)] mx-auto mb-3" />
              <p className="text-sm text-[var(--clay-400)]">
                {activeTab === 'gaps'
                  ? 'Great! You appear in all tracked prompts.'
                  : 'No mentions found matching your search.'}
              </p>
            </div>
          ) : (
            filteredPrompts.map((prompt) => {
              const isExpanded = expandedQuery === prompt.query;

              return (
                <div key={prompt.query} className={clsx(isExpanded && 'bg-[var(--clay-50)]/30')}>
                  <button
                    onClick={() => setExpandedQuery(isExpanded ? null : prompt.query)}
                    className="w-full grid grid-cols-[1fr_140px_80px_80px_80px_100px] px-5 py-3.5 text-left hover:bg-[var(--clay-50)] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ChevronDown className={clsx(
                        'w-4 h-4 text-[var(--clay-300)] flex-shrink-0 transition-transform',
                        isExpanded && 'rotate-180'
                      )} />
                      <span className="text-sm text-[var(--clay-800)] truncate font-medium">{prompt.query}</span>
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {prompt.llms.slice(0, 3).map((llm) => {
                        const color = getLlmColor(llm);
                        return (
                          <span
                            key={llm}
                            className={clsx('inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium', color.bg, color.text)}
                          >
                            <span className={clsx('w-1.5 h-1.5 rounded-full', color.dot)} />
                            {llm.split('-')[0]}
                          </span>
                        );
                      })}
                      {prompt.llms.length > 3 && (
                        <span className="text-[10px] text-[var(--clay-400)]">+{prompt.llms.length - 3}</span>
                      )}
                    </div>
                    <div className="text-sm text-[var(--clay-800)] text-right font-semibold tabular-nums">
                      {prompt.mentionCount}
                    </div>
                    <div className="text-sm text-[var(--clay-600)] text-right tabular-nums">
                      {prompt.citationCount}
                    </div>
                    <div className="text-sm text-[var(--clay-600)] text-right tabular-nums">
                      {prompt.avgPosition ? `#${prompt.avgPosition}` : '—'}
                    </div>
                    <div className="text-sm text-[var(--clay-500)] text-right">
                      {prompt.competitors.length > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          {prompt.competitors.length}
                        </span>
                      ) : '—'}
                    </div>
                  </button>

                  {/* Expanded: Individual mention details */}
                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1 ml-6">
                      <div className="space-y-2">
                        {prompt.mentions.map((m) => {
                          const color = getLlmColor(m.llm);
                          return (
                            <div
                              key={m.id}
                              className="bg-white rounded-lg p-3 border border-[var(--clay-200)]"
                            >
                              <div className="flex items-center gap-2 mb-2 flex-wrap">
                                <span className={clsx(
                                  'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium',
                                  color.bg, color.text
                                )}>
                                  <span className={clsx('w-1.5 h-1.5 rounded-full', color.dot)} />
                                  {m.llm}
                                </span>
                                <span className="text-xs text-[var(--clay-500)]">{m.domain}</span>
                                {m.sentiment && (
                                  <span className={clsx(
                                    'text-xs px-2 py-0.5 rounded-full font-medium',
                                    sentimentColors[m.sentiment] || 'bg-gray-50 text-gray-600'
                                  )}>
                                    {m.sentiment}
                                  </span>
                                )}
                                {m.usageType === 'cited' && (
                                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-50 text-green-700">
                                    Cited
                                  </span>
                                )}
                                {m.rank && (
                                  <span className="text-xs text-[var(--clay-400)]">
                                    Position #{m.rank}
                                  </span>
                                )}
                                {!m.found && (
                                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-50 text-red-600">
                                    Not Found
                                  </span>
                                )}
                              </div>
                              {m.snippet && (
                                <p className="text-xs text-[var(--clay-600)] leading-relaxed line-clamp-3">
                                  {m.snippet}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {filteredPrompts.length > 0 && (
          <div className="px-5 py-3 border-t border-[var(--clay-100)] bg-[var(--clay-50)]/50">
            <p className="text-xs text-[var(--clay-400)]">
              Showing {filteredPrompts.length} prompt{filteredPrompts.length !== 1 ? 's' : ''}
              {search && ` matching "${search}"`}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── KPI Card Component ──────────────────────────────────────────────────
function KPICard({
  label,
  value,
  icon: Icon,
  diff,
  subtitle,
  accentColor,
}: {
  label: string;
  value: string | number;
  icon: any;
  diff?: number | null;
  subtitle?: string;
  accentColor?: 'green' | 'blue' | 'amber';
}) {
  const iconBgMap: Record<string, string> = { green: 'bg-green-50', blue: 'bg-blue-50', amber: 'bg-amber-50' };
  const iconColorMap: Record<string, string> = { green: 'text-green-500', blue: 'text-blue-500', amber: 'text-amber-500' };
  const iconBg = (accentColor && iconBgMap[accentColor]) || 'bg-[var(--clay-50)]';
  const iconColor = (accentColor && iconColorMap[accentColor]) || 'text-[var(--clay-400)]';

  return (
    <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm text-[var(--clay-500)]">{label}</span>
        <div className={clsx('w-8 h-8 rounded-lg flex items-center justify-center', iconBg)}>
          <Icon className={clsx('w-4 h-4', iconColor)} />
        </div>
      </div>
      <div className="text-2xl font-bold text-[var(--clay-900)]">{value}</div>
      <div className="flex items-center gap-2 mt-1">
        {diff !== null && diff !== undefined && (
          <span className={clsx(
            'inline-flex items-center gap-0.5 text-xs font-medium',
            diff > 0 ? 'text-green-600' : diff < 0 ? 'text-red-500' : 'text-[var(--clay-400)]'
          )}>
            {diff > 0 ? <ArrowUpRight className="w-3 h-3" /> : diff < 0 ? <ArrowDownRight className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
            {diff > 0 ? '+' : ''}{diff} vs last scan
          </span>
        )}
        {subtitle && !diff && (
          <span className="text-xs text-[var(--clay-400)]">{subtitle}</span>
        )}
      </div>
    </div>
  );
}
