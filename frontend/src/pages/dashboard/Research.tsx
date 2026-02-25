import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Eye,
  Lightbulb,
  Medal,
  Search,
  Shield,
  Sparkles,
  Star,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../api';

interface Summary {
  visibilityScore: number;
  totalMentions: number;
  totalGaps: number;
  winRate: number;
  sentimentScore: number;
  totalCompetitorMentions: number;
  presenceRate: number;
  shareOfVoice: number;
}

interface Gap {
  query: string;
  keyword: string;
  funnel_stage: string;
  competitors_mentioned: string[];
  priority: string;
}

interface CompetitorWin {
  query: string;
  llm: string;
  funnel: string;
  yourRank: number;
  yourPosition: number;
  competitorDomain: string;
  competitorRank: number;
  competitorPosition: number;
}

interface YourWin {
  query: string;
  llm: string;
  funnel: string;
  yourRank: number;
  competitorDomain: string | null;
  competitorRank: number | null;
}

interface HeadToHead {
  domain: string;
  you: {
    visibilityScore: number;
    mentions: number;
    avgRank: number | null;
    sentiment: { positive: number; neutral: number; negative: number };
    shareOfVoice: number;
    presenceRate: number;
    perLlm: Record<string, number>;
  };
  competitor: {
    visibilityScore: number;
    mentions: number;
    avgRank: number | null;
    sentiment: { positive: number; neutral: number; negative: number };
    shareOfVoice: number;
    presenceRate: number;
    perLlm: Record<string, number>;
  };
}

interface Recommendation {
  type: string;
  title: string;
  description: string;
  priority: string;
}

interface PlatformBreakdown {
  platform: string;
  yourMentions: number;
  competitorMentions: Record<string, number>;
}

interface ResearchData {
  domain: string;
  competitors: string[];
  scanDate: string | null;
  summary: Summary | null;
  gaps: Gap[];
  competitorWins: CompetitorWin[];
  yourWins: YourWin[];
  headToHead: HeadToHead[];
  recommendations: Recommendation[];
  platformBreakdown: PlatformBreakdown[];
  llms: string[];
}

function ScoreRing({ score, size = 48, label }: { score: number; size?: number; label?: string }) {
  const r = (size - 6) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 70 ? 'text-green-500' : score >= 40 ? 'text-yellow-500' : 'text-red-500';
  const stroke = score >= 70 ? 'stroke-green-500' : score >= 40 ? 'stroke-yellow-500' : 'stroke-red-500';

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--clay-100)" strokeWidth={3} />
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            className={stroke}
            strokeWidth={3} strokeLinecap="round"
            strokeDasharray={circumference} strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.6s ease' }}
          />
        </svg>
        <span className={clsx('absolute text-xs font-bold', color)}>{score}</span>
      </div>
      {label && <span className="text-[10px] text-[var(--clay-500)]">{label}</span>}
    </div>
  );
}

function FunnelBadge({ stage }: { stage: string }) {
  const config: Record<string, { bg: string; text: string }> = {
    awareness: { bg: 'bg-blue-50', text: 'text-blue-700' },
    consideration: { bg: 'bg-purple-50', text: 'text-purple-700' },
    decision: { bg: 'bg-orange-50', text: 'text-orange-700' },
  };
  const c = config[stage] || config.consideration;
  return (
    <span className={clsx('text-[10px] px-2 py-0.5 rounded-full font-medium capitalize', c.bg, c.text)}>
      {stage}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const c = priority === 'high'
    ? 'bg-red-50 text-red-700'
    : 'bg-yellow-50 text-yellow-700';
  return (
    <span className={clsx('text-[10px] px-2 py-0.5 rounded-full font-medium capitalize', c)}>
      {priority}
    </span>
  );
}

function ComparisonBar({ label, yours, theirs, maxVal }: { label: string; yours: number; theirs: number; maxVal: number }) {
  const max = maxVal || Math.max(yours, theirs, 1);
  const yourPct = Math.min((yours / max) * 100, 100);
  const theirPct = Math.min((theirs / max) * 100, 100);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--clay-600)]">{label}</span>
        <div className="flex items-center gap-3 text-[10px]">
          <span className="text-blue-600 font-medium">{yours}</span>
          <span className="text-[var(--clay-400)]">vs</span>
          <span className="text-orange-600 font-medium">{theirs}</span>
        </div>
      </div>
      <div className="flex gap-1 h-2">
        <div className="flex-1 bg-[var(--clay-100)] rounded-full overflow-hidden">
          <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${yourPct}%` }} />
        </div>
        <div className="flex-1 bg-[var(--clay-100)] rounded-full overflow-hidden">
          <div className="h-full bg-orange-500 rounded-full transition-all duration-500" style={{ width: `${theirPct}%` }} />
        </div>
      </div>
    </div>
  );
}

export default function ResearchPage() {
  const [data, setData] = useState<ResearchData | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedGaps, setExpandedGaps] = useState(false);
  const [expandedWins, setExpandedWins] = useState(false);
  const [expandedLosses, setExpandedLosses] = useState(false);
  const [selectedCompetitor, setSelectedCompetitor] = useState<string | null>(null);

  useEffect(() => {
    fetchResearch();
  }, []);

  const fetchResearch = async () => {
    try {
      const res = await api.fetch('/api/dashboard/research');
      const json = await res.json();
      setData(json);
      if (json.headToHead?.length > 0) {
        setSelectedCompetitor(json.headToHead[0].domain);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-8 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-28 rounded-xl" />
          ))}
        </div>
        <div className="skeleton h-64 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="skeleton h-48 rounded-xl" />
          <div className="skeleton h-48 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!data?.summary) {
    return (
      <div className="text-center py-20">
        <Search className="w-12 h-12 text-[var(--clay-300)] mx-auto mb-4" />
        <h3 className="text-lg font-medium text-[var(--clay-700)]">No competitive data yet</h3>
        <p className="text-sm text-[var(--clay-500)] mt-2 max-w-md mx-auto">
          Run a scan with competitors added to generate competitive intelligence insights. Add competitors in the Visibility page.
        </p>
      </div>
    );
  }

  const { summary, gaps, competitorWins, yourWins, headToHead, recommendations, platformBreakdown } = data;
  const selectedH2H = headToHead.find((h) => h.domain === selectedCompetitor) || headToHead[0];

  const gapsToShow = expandedGaps ? gaps : gaps.slice(0, 5);
  const winsToShow = expandedWins ? yourWins : yourWins.slice(0, 5);
  const lossesToShow = expandedLosses ? competitorWins : competitorWins.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[var(--clay-900)]">Competitive Intelligence</h2>
          <p className="text-sm text-[var(--clay-500)] mt-1">
            Actionable insights to improve your AI visibility vs competitors
          </p>
        </div>
        {data.scanDate && (
          <div className="flex items-center gap-2 text-xs text-[var(--clay-400)]">
            <Sparkles className="w-3.5 h-3.5" />
            Last scan: {new Date(data.scanDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">Visibility</span>
            <Eye className="w-4 h-4 text-[var(--clay-400)]" />
          </div>
          <div className="flex items-end gap-3">
            <ScoreRing score={summary.visibilityScore} size={52} />
            <div>
              <span className="text-2xl font-bold text-[var(--clay-900)]">{summary.visibilityScore}</span>
              <span className="text-xs text-[var(--clay-400)] ml-1">/100</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">Gaps Found</span>
            <Target className="w-4 h-4 text-red-400" />
          </div>
          <div className="flex items-end gap-2">
            <span className="text-2xl font-bold text-[var(--clay-900)]">{summary.totalGaps}</span>
            <span className="text-xs text-[var(--clay-500)] mb-1">queries to target</span>
          </div>
          {summary.totalGaps > 0 && (
            <p className="text-[10px] text-red-600 mt-2">
              Competitors appear in {summary.totalGaps} queries where you don&apos;t
            </p>
          )}
        </div>

        <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">Win Rate</span>
            <Trophy className="w-4 h-4 text-yellow-500" />
          </div>
          <div className="flex items-end gap-2">
            <span className="text-2xl font-bold text-[var(--clay-900)]">{summary.winRate}%</span>
          </div>
          <p className="text-[10px] text-[var(--clay-500)] mt-2">
            You rank higher in {yourWins.length} of {yourWins.length + competitorWins.length} head-to-head queries
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">Sentiment</span>
            <Star className="w-4 h-4 text-green-500" />
          </div>
          <div className="flex items-end gap-2">
            <span className="text-2xl font-bold text-[var(--clay-900)]">{summary.sentimentScore}%</span>
            <span className="text-xs text-[var(--clay-500)] mb-1">positive</span>
          </div>
          <p className="text-[10px] text-[var(--clay-500)] mt-2">
            {summary.totalMentions} total mention{summary.totalMentions !== 1 ? 's' : ''} across AI engines
          </p>
        </div>
      </div>

      {/* AI Recommendations */}
      {recommendations.length > 0 && (
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-6 border border-blue-100">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-7 h-7 rounded-lg bg-blue-100 flex items-center justify-center">
              <Lightbulb className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--clay-900)]">Action Items</h3>
              <p className="text-[10px] text-[var(--clay-500)]">AI-generated recommendations to improve your visibility</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recommendations.slice(0, 6).map((rec, i) => (
              <div key={i} className="bg-white/80 backdrop-blur-sm rounded-lg p-4 border border-blue-100/50">
                <div className="flex items-start gap-3">
                  <div className={clsx(
                    'w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5',
                    rec.type === 'content' ? 'bg-purple-100' :
                    rec.type === 'improve' ? 'bg-yellow-100' :
                    rec.type === 'sentiment' ? 'bg-red-100' :
                    rec.type === 'citation' ? 'bg-green-100' : 'bg-blue-100'
                  )}>
                    {rec.type === 'content' ? <Zap className="w-3.5 h-3.5 text-purple-600" /> :
                     rec.type === 'improve' ? <TrendingUp className="w-3.5 h-3.5 text-yellow-600" /> :
                     rec.type === 'sentiment' ? <AlertTriangle className="w-3.5 h-3.5 text-red-600" /> :
                     rec.type === 'citation' ? <ExternalLink className="w-3.5 h-3.5 text-green-600" /> :
                     <BarChart3 className="w-3.5 h-3.5 text-blue-600" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-xs font-medium text-[var(--clay-800)] truncate">{rec.title}</h4>
                      <PriorityBadge priority={rec.priority} />
                    </div>
                    <p className="text-[11px] text-[var(--clay-500)] leading-relaxed">{rec.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Competitive Gap Analysis */}
      <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-red-50 flex items-center justify-center">
              <Target className="w-3.5 h-3.5 text-red-600" />
            </div>
            <h3 className="text-base font-semibold text-[var(--clay-800)]">Competitive Gaps</h3>
          </div>
          <span className="text-xs text-[var(--clay-400)]">{gaps.length} gap{gaps.length !== 1 ? 's' : ''}</span>
        </div>
        <p className="text-xs text-[var(--clay-500)] mb-4 ml-8">Queries where competitors are mentioned but you&apos;re not</p>

        {gaps.length === 0 ? (
          <div className="text-center py-8 text-sm text-[var(--clay-400)]">
            <Shield className="w-8 h-8 text-green-300 mx-auto mb-2" />
            No gaps found — you&apos;re visible everywhere your competitors are
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--clay-100)]">
                    <th className="text-left text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider py-2 pr-4">Query</th>
                    <th className="text-left text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider py-2 pr-4">Competitors</th>
                    <th className="text-left text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider py-2 pr-4">Funnel</th>
                    <th className="text-left text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider py-2">Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {gapsToShow.map((gap, i) => (
                    <tr key={i} className="border-b border-[var(--clay-50)] last:border-0 hover:bg-[var(--clay-50)]/50">
                      <td className="py-3 pr-4 max-w-xs">
                        <p className="text-xs text-[var(--clay-700)] leading-relaxed">{gap.query}</p>
                        {gap.keyword && <p className="text-[10px] text-[var(--clay-400)] mt-0.5">{gap.keyword}</p>}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1">
                          {gap.competitors_mentioned.map((c, ci) => (
                            <span key={ci} className="text-[10px] bg-orange-50 text-orange-700 px-2 py-0.5 rounded-full">
                              {c}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <FunnelBadge stage={gap.funnel_stage} />
                      </td>
                      <td className="py-3">
                        <PriorityBadge priority={gap.priority} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {gaps.length > 5 && (
              <button
                onClick={() => setExpandedGaps(!expandedGaps)}
                className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 mt-3 mx-auto"
              >
                {expandedGaps ? 'Show less' : `Show all ${gaps.length} gaps`}
                {expandedGaps ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </>
        )}
      </div>

      {/* Head-to-Head + Platform Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Head-to-Head */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-6 h-6 rounded-lg bg-blue-50 flex items-center justify-center">
              <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <h3 className="text-base font-semibold text-[var(--clay-800)]">Head-to-Head</h3>
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-4 ml-8">Side-by-side comparison with competitors</p>

          {headToHead.length > 1 && (
            <div className="flex flex-wrap gap-1.5 mb-4">
              {headToHead.map((h) => (
                <button
                  key={h.domain}
                  onClick={() => setSelectedCompetitor(h.domain)}
                  className={clsx(
                    'text-[11px] px-3 py-1 rounded-full font-medium transition-colors',
                    selectedCompetitor === h.domain
                      ? 'bg-[var(--clay-800)] text-white'
                      : 'bg-[var(--clay-100)] text-[var(--clay-600)] hover:bg-[var(--clay-200)]'
                  )}
                >
                  {h.domain}
                </button>
              ))}
            </div>
          )}

          {selectedH2H && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-[var(--clay-400)] mb-2">
                <span className="flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-blue-500" />
                  {data.domain}
                </span>
                <span className="flex items-center gap-1">
                  {selectedH2H.domain}
                  <div className="w-2 h-2 rounded-full bg-orange-500" />
                </span>
              </div>

              <ComparisonBar
                label="Visibility Score"
                yours={selectedH2H.you.visibilityScore}
                theirs={selectedH2H.competitor.visibilityScore}
                maxVal={100}
              />
              <ComparisonBar
                label="Total Mentions"
                yours={selectedH2H.you.mentions}
                theirs={selectedH2H.competitor.mentions}
                maxVal={0}
              />
              <ComparisonBar
                label="Share of Voice"
                yours={Math.round(selectedH2H.you.shareOfVoice)}
                theirs={Math.round(selectedH2H.competitor.shareOfVoice)}
                maxVal={100}
              />
              <ComparisonBar
                label="Positive Sentiment"
                yours={selectedH2H.you.sentiment.positive}
                theirs={selectedH2H.competitor.sentiment.positive}
                maxVal={0}
              />
            </div>
          )}
        </div>

        {/* Platform Breakdown */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-6 h-6 rounded-lg bg-purple-50 flex items-center justify-center">
              <BarChart3 className="w-3.5 h-3.5 text-purple-600" />
            </div>
            <h3 className="text-base font-semibold text-[var(--clay-800)]">By Platform</h3>
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-4 ml-8">Your mentions vs competitors per AI engine</p>

          {platformBreakdown.length === 0 ? (
            <div className="text-center py-8 text-sm text-[var(--clay-400)]">No platform data</div>
          ) : (
            <div className="space-y-4">
              {platformBreakdown.map((p) => {
                const maxCompMentions = Math.max(...Object.values(p.competitorMentions), 0);
                const maxVal = Math.max(p.yourMentions, maxCompMentions, 1);
                const yourPct = (p.yourMentions / maxVal) * 100;

                return (
                  <div key={p.platform} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--clay-700)]">{p.platform}</span>
                      <span className="text-xs text-[var(--clay-500)]">{p.yourMentions} mention{p.yourMentions !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="h-3 bg-[var(--clay-100)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-500 rounded-full transition-all duration-500"
                        style={{ width: `${yourPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {Object.entries(p.competitorMentions).map(([domain, count]) => (
                        <span key={domain} className="text-[10px] text-[var(--clay-400)]">
                          {domain}: <span className="text-[var(--clay-600)] font-medium">{count}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Your Wins + Competitor Wins */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Your Wins */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-green-50 flex items-center justify-center">
                <Crown className="w-3.5 h-3.5 text-green-600" />
              </div>
              <h3 className="text-base font-semibold text-[var(--clay-800)]">Your Strengths</h3>
            </div>
            <span className="text-xs text-green-600 font-medium">{yourWins.length} win{yourWins.length !== 1 ? 's' : ''}</span>
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-4 ml-8">Queries where you rank higher than competitors</p>

          {yourWins.length === 0 ? (
            <div className="text-center py-6 text-sm text-[var(--clay-400)]">No ranking wins yet</div>
          ) : (
            <div className="space-y-2">
              {winsToShow.map((w, i) => (
                <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-green-50/30 border border-green-100/50">
                  <div className="w-6 h-6 rounded-md bg-green-100 flex items-center justify-center text-green-700 text-[10px] font-bold flex-shrink-0">
                    #{w.yourRank}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[var(--clay-700)] leading-relaxed line-clamp-2">{w.query}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] text-[var(--clay-400)]">{w.llm}</span>
                      {w.competitorDomain && (
                        <span className="text-[10px] text-[var(--clay-400)]">
                          beat {w.competitorDomain} (#{w.competitorRank})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {yourWins.length > 5 && (
                <button
                  onClick={() => setExpandedWins(!expandedWins)}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 mt-2 mx-auto"
                >
                  {expandedWins ? 'Show less' : `Show all ${yourWins.length}`}
                  {expandedWins ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Competitor Wins */}
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-red-50 flex items-center justify-center">
                <TrendingDown className="w-3.5 h-3.5 text-red-600" />
              </div>
              <h3 className="text-base font-semibold text-[var(--clay-800)]">Where They Beat You</h3>
            </div>
            <span className="text-xs text-red-600 font-medium">{competitorWins.length} loss{competitorWins.length !== 1 ? 'es' : ''}</span>
          </div>
          <p className="text-xs text-[var(--clay-500)] mb-4 ml-8">Queries where competitors rank higher</p>

          {competitorWins.length === 0 ? (
            <div className="text-center py-6 text-sm text-[var(--clay-400)]">
              <Trophy className="w-6 h-6 text-green-300 mx-auto mb-1" />
              No competitor wins — you dominate all ranked queries
            </div>
          ) : (
            <div className="space-y-2">
              {lossesToShow.map((w, i) => (
                <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-red-50/30 border border-red-100/50">
                  <div className="w-6 h-6 rounded-md bg-red-100 flex items-center justify-center text-red-700 text-[10px] font-bold flex-shrink-0">
                    #{w.yourRank}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[var(--clay-700)] leading-relaxed line-clamp-2">{w.query}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] text-[var(--clay-400)]">{w.llm}</span>
                      <span className="text-[10px] text-orange-600 font-medium">
                        {w.competitorDomain} ranks #{w.competitorRank}
                      </span>
                    </div>
                  </div>
                  <ArrowRight className="w-3 h-3 text-[var(--clay-300)] flex-shrink-0 mt-1" />
                </div>
              ))}
              {competitorWins.length > 5 && (
                <button
                  onClick={() => setExpandedLosses(!expandedLosses)}
                  className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 mt-2 mx-auto"
                >
                  {expandedLosses ? 'Show less' : `Show all ${competitorWins.length}`}
                  {expandedLosses ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
