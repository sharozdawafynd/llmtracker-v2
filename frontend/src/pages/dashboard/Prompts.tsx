import { useEffect, useState, useMemo, useRef } from 'react';
import { Search, Loader2, MessageSquare, Plus, X, Trash2, ArrowLeft, Info, Sparkles, Check, ExternalLink, RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../api';

// ─── Types ───────────────────────────────────────────────────────────────
interface PromptData {
  id: string;
  keyword: string;
  query: string;
  funnelStage: string | null;
  mentionCount: number;
  citationCount: number;
  avgPosition: number | null;
  competitors: string[];
  mentionRate: number;
  score: number;
  isUserCreated: boolean;
}

interface Summary {
  total: number;
  funnelDistribution: Record<string, number>;
  avgMentionRate: number;
}

interface ApiResponse {
  prompts: PromptData[];
  summary: Summary | null;
  domain: string;
  scanDate: string | null;
  gscConnected?: boolean;
}

interface GSCSuggestion {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  score: number;
  category: string;
  signals: string[];
}

interface GSCSuggestResponse {
  suggestions: GSCSuggestion[];
  meta: {
    totalFetched: number;
    afterFiltering: number;
    finalCount: number;
    categories: Record<string, number>;
  };
}

// ─── Constants ───────────────────────────────────────────────────────────
const funnelConfig: Record<string, { label: string; color: string; barColor: string; dotColor: string }> = {
  consideration: { label: 'Commercial', color: 'bg-red-50 text-red-700', barColor: 'bg-red-400', dotColor: 'bg-red-400' },
  awareness: { label: 'Informational', color: 'bg-amber-50 text-amber-700', barColor: 'bg-amber-400', dotColor: 'bg-amber-400' },
  decision: { label: 'Brand', color: 'bg-yellow-50 text-yellow-600', barColor: 'bg-yellow-400', dotColor: 'bg-yellow-400' },
};

// Topic color palette — cycles through
const topicColors = [
  { bg: 'bg-red-50', text: 'text-red-700', dot: 'bg-red-400' },
  { bg: 'bg-blue-50', text: 'text-blue-700', dot: 'bg-blue-500' },
  { bg: 'bg-green-50', text: 'text-green-700', dot: 'bg-green-500' },
  { bg: 'bg-purple-50', text: 'text-purple-700', dot: 'bg-purple-500' },
  { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-500' },
  { bg: 'bg-pink-50', text: 'text-pink-700', dot: 'bg-pink-500' },
  { bg: 'bg-cyan-50', text: 'text-cyan-700', dot: 'bg-cyan-500' },
  { bg: 'bg-orange-50', text: 'text-orange-700', dot: 'bg-orange-500' },
];

const categoryConfig: Record<string, { label: string; color: string }> = {
  question: { label: 'Question', color: 'bg-blue-50 text-blue-700' },
  'best-of': { label: 'Best-of', color: 'bg-pink-50 text-pink-700' },
  competitor: { label: 'Competitor', color: 'bg-red-50 text-red-700' },
};

function getScoreColor(score: number): string {
  if (score >= 70) return 'text-green-500';
  if (score >= 40) return 'text-amber-500';
  return 'text-red-400';
}

function getScoreStroke(score: number): string {
  if (score >= 70) return 'stroke-green-500';
  if (score >= 40) return 'stroke-amber-500';
  return 'stroke-red-400';
}

function getStatusDot(mentionRate: number): string {
  if (mentionRate >= 80) return 'bg-green-500';
  if (mentionRate >= 50) return 'bg-amber-400';
  return 'bg-red-400';
}

// Truncate keyword to max length
function truncateKeyword(kw: string, max: number = 20): string {
  // Strip markdown bold markers
  const clean = kw.replace(/\*\*/g, '').trim();
  // Take first meaningful part
  const parts = clean.split(/[(/–—,]/).map((s) => s.trim());
  const first = parts[0] || clean;
  return first.length > max ? first.slice(0, max) + '...' : first;
}

// ─── Circular Score Component ────────────────────────────────────────────
function ScoreRing({ score, size = 36 }: { score: number; size?: number }) {
  const r = (size - 6) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--clay-100)"
          strokeWidth={3}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          className={getScoreStroke(score)}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <span className={clsx('absolute text-[10px] font-bold', getScoreColor(score))}>
        {score}
      </span>
    </div>
  );
}

// --- Markdown Snippet Renderer with auto-linked domains ---
function SnippetRenderer({ text }: { text: string }) {
  // Tokenize a string into segments: plain text, bold, markdown links, and auto-detected domains/URLs
  const tokenize = (input: string): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    let rest = input;
    let k = 0;

    // Regex for domain-like patterns (e.g. Createreceipt.com, wave.com, zoho.com/invoice)
    const domainRe = /([a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z]{2,}(?:\/[^\s),*]*)?)/;
    // Regex for full URLs
    const urlRe = /(https?:\/\/[^\s)]+)/;

    while (rest.length > 0) {
      // 1. Markdown link [text](url)
      const linkM = rest.match(/^([\s\S]*?)\[([^\]]+)\]\(([^)]+)\)/);
      // 2. Bold **text**
      const boldM = rest.match(/^([\s\S]*?)\*\*([^*]+)\*\*/);
      // 3. Full URL https://...
      const urlM = rest.match(new RegExp('^([\\s\\S]*?)' + urlRe.source));
      // 4. Domain name
      const domM = rest.match(new RegExp('^([\\s\\S]*?)(?<![a-zA-Z0-9/])' + domainRe.source));

      // Find the earliest match
      type Match = { type: string; idx: number; match: RegExpMatchArray };
      const candidates: Match[] = [];
      if (linkM) candidates.push({ type: 'link', idx: linkM[1].length, match: linkM });
      if (boldM) candidates.push({ type: 'bold', idx: boldM[1].length, match: boldM });
      if (urlM && urlM[1] !== undefined) candidates.push({ type: 'url', idx: urlM[1].length, match: urlM });

      // Only auto-link domains that look like real domains (not common words like "e.g." or endings like ".com/")
      if (domM && domM[1] !== undefined) {
        const dom = domM[2] || domM[1];
        const ext = dom.split('.').pop()?.toLowerCase() || '';
        const validExts = ['com','org','net','io','co','ai','app','dev','me','us','uk','in','pro','biz','info','cc','xyz','store','online','site','tech','cloud','media'];
        if (validExts.includes(ext.replace(/\/.*/, ''))) {
          candidates.push({ type: 'domain', idx: domM[1].length, match: domM });
        }
      }

      if (candidates.length === 0) {
        nodes.push(<span key={k++}>{rest}</span>);
        break;
      }

      // Pick earliest, prefer link > bold > url > domain on tie
      candidates.sort((a, b) => a.idx - b.idx || ['link','bold','url','domain'].indexOf(a.type) - ['link','bold','url','domain'].indexOf(b.type));
      const winner = candidates[0];

      if (winner.type === 'link') {
        const m = winner.match;
        if (m[1]) nodes.push(<span key={k++}>{m[1]}</span>);
        nodes.push(
          <a key={k++} href={m[3]} target="_blank" rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-medium">
            {m[2]}
          </a>
        );
        rest = rest.slice(m[0].length);
      } else if (winner.type === 'bold') {
        const m = winner.match;
        if (m[1]) nodes.push(<span key={k++}>{m[1]}</span>);
        // Check if bold content is a domain — make it a link
        const boldText = m[2];
        const isDomain = /^[a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z]{2,}/.test(boldText);
        if (isDomain) {
          const href = boldText.startsWith('http') ? boldText : `https://${boldText}`;
          nodes.push(
            <a key={k++} href={href} target="_blank" rel="noopener noreferrer"
              className="text-blue-600 hover:text-blue-800 underline underline-offset-2 font-semibold">
              {boldText}
            </a>
          );
        } else {
          nodes.push(<strong key={k++} className="font-semibold text-[var(--clay-900)]">{boldText}</strong>);
        }
        rest = rest.slice(m[0].length);
      } else if (winner.type === 'url') {
        const m = winner.match;
        if (m[1]) nodes.push(<span key={k++}>{m[1]}</span>);
        nodes.push(
          <a key={k++} href={m[2]} target="_blank" rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 underline underline-offset-2">
            {m[2]}
          </a>
        );
        rest = rest.slice(m[0].length);
      } else if (winner.type === 'domain') {
        const m = winner.match;
        if (m[1]) nodes.push(<span key={k++}>{m[1]}</span>);
        const domain = m[2] || m[1];
        const href = `https://${domain.replace(/\/$/, '')}`;
        nodes.push(
          <a key={k++} href={href} target="_blank" rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 underline underline-offset-2">
            {domain}
          </a>
        );
        rest = rest.slice(m[0].length);
      }
    }

    return nodes;
  };

  const lines = text.split('\n');

  return (
    <div className="text-sm text-[var(--clay-700)] leading-relaxed space-y-1.5">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-2" />;

        if (trimmed.startsWith('### '))
          return <h4 key={i} className="font-semibold text-[var(--clay-900)] text-sm mt-2">{tokenize(trimmed.slice(4))}</h4>;
        if (trimmed.startsWith('## '))
          return <h3 key={i} className="font-semibold text-[var(--clay-900)] text-base mt-2">{tokenize(trimmed.slice(3))}</h3>;

        // Bullet / numbered list
        if (/^[-*\u2022]\s/.test(trimmed) || /^\d+[.)]\s/.test(trimmed)) {
          const numMatch = trimmed.match(/^(\d+)[.)]\s*/);
          const bullet = numMatch ? numMatch[1] + '.' : '\u2022';
          const bulletText = numMatch ? trimmed.slice(numMatch[0].length) : trimmed.replace(/^[-*\u2022]\s*/, '');
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="text-[var(--clay-400)] flex-shrink-0 w-5 text-right">{bullet}</span>
              <span className="flex-1">{tokenize(bulletText)}</span>
            </div>
          );
        }

        return <p key={i}>{tokenize(trimmed)}</p>;
      })}
    </div>
  );
}

// ─── Create Prompt Modal ─────────────────────────────────────────────────
function CreatePromptModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setInput('');
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  // Close on escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (open) window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const handleSubmit = async () => {
    const lines = input
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setError('Enter at least one prompt');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const res = await api.fetch('/api/dashboard/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompts: lines }),
      });

      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to create prompts');
        return;
      }

      onCreated();
      onClose();
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-2xl border border-[var(--clay-200)] w-full max-w-lg mx-4 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--clay-100)]">
          <div>
            <h3 className="text-base font-semibold text-[var(--clay-900)]">Create Prompts</h3>
            <p className="text-xs text-[var(--clay-500)] mt-0.5">Add prompts to track across AI engines</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--clay-100)] transition-colors text-[var(--clay-400)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          <label className="block text-sm font-medium text-[var(--clay-700)] mb-2">
            Prompt queries
          </label>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={"Best project management tools for startups\nHow to automate customer support with AI\nWhat is the most reliable cloud hosting provider"}
            rows={5}
            className="w-full px-3 py-2.5 text-sm border border-[var(--clay-200)] rounded-lg bg-[var(--clay-50)] focus:outline-none focus:border-[var(--clay-400)] focus:bg-white transition-colors placeholder:text-[var(--clay-300)] resize-none"
          />
          <p className="text-[11px] text-[var(--clay-400)] mt-1.5">
            One prompt per line. Duplicate prompts will be skipped.
          </p>

          {error && (
            <p className="text-sm text-red-600 mt-2">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[var(--clay-100)] bg-[var(--clay-50)]/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[var(--clay-600)] hover:text-[var(--clay-800)] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || !input.trim()}
            className={clsx(
              'px-5 py-2 text-sm font-medium rounded-lg transition-all flex items-center gap-2',
              saving || !input.trim()
                ? 'bg-[var(--clay-200)] text-[var(--clay-400)] cursor-not-allowed'
                : 'bg-[var(--clay-800)] text-white hover:bg-[var(--clay-900)]'
            )}
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? 'Creating...' : 'Create Prompts'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── GSC Suggestions Modal ──────────────────────────────────────────────
function GSCSuggestionsModal({
  open,
  onClose,
  suggestions,
  meta,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  suggestions: GSCSuggestion[];
  meta: GSCSuggestResponse['meta'];
  onAdd: (queries: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [adding, setAdding] = useState(false);

  // Select all on open
  useEffect(() => {
    if (open) {
      setSelected(new Set(suggestions.map((s) => s.query)));
      setActiveCategory('all');
    }
  }, [open, suggestions]);

  // Close on escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (open) window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const toggleSelect = (query: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(query)) next.delete(query);
      else next.add(query);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filteredSuggestions.length) {
      // Deselect all visible
      const visibleQueries = new Set(filteredSuggestions.map(s => s.query));
      setSelected(prev => {
        const next = new Set(prev);
        visibleQueries.forEach(q => next.delete(q));
        return next;
      });
    } else {
      // Select all visible
      setSelected(prev => {
        const next = new Set(prev);
        filteredSuggestions.forEach(s => next.add(s.query));
        return next;
      });
    }
  };

  const filteredSuggestions = activeCategory === 'all'
    ? suggestions
    : suggestions.filter((s) => s.category === activeCategory);

  const handleAdd = async () => {
    const queries = [...selected];
    if (queries.length === 0) return;
    setAdding(true);
    await onAdd(queries);
    setAdding(false);
  };

  if (!open) return null;

  const categories = [
    { key: 'all', label: 'All', count: suggestions.length },
    ...Object.entries(meta.categories)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({
        key,
        label: categoryConfig[key]?.label || key,
        count,
      })),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-white rounded-2xl shadow-2xl border border-[var(--clay-200)] w-full max-w-2xl mx-4 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--clay-100)] flex-shrink-0">
          <div>
            <h3 className="text-base font-semibold text-[var(--clay-900)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Suggested Prompts from Search Console
            </h3>
            <p className="text-xs text-[var(--clay-500)] mt-0.5">
              Analyzed {meta.totalFetched.toLocaleString()} queries &middot; {meta.afterFiltering.toLocaleString()} matched &middot; {meta.finalCount} suggestions
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--clay-100)] transition-colors text-[var(--clay-400)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category tabs */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-[var(--clay-100)] overflow-x-auto flex-shrink-0">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap flex items-center gap-1.5',
                activeCategory === cat.key
                  ? 'bg-[var(--clay-800)] text-white'
                  : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)]'
              )}
            >
              {cat.label}
              <span className={clsx(
                'text-[10px] px-1.5 py-0.5 rounded-full',
                activeCategory === cat.key
                  ? 'bg-white/20'
                  : 'bg-[var(--clay-100)]'
              )}>
                {cat.count}
              </span>
            </button>
          ))}
        </div>

        {/* Suggestion list */}
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {filteredSuggestions.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-[var(--clay-400)]">No suggestions in this category</p>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredSuggestions.map((s) => (
                <label
                  key={s.query}
                  className={clsx(
                    'flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-colors',
                    selected.has(s.query) ? 'bg-blue-50/50' : 'hover:bg-[var(--clay-50)]'
                  )}
                >
                  {/* Checkbox */}
                  <div className="flex-shrink-0 mt-0.5">
                    <div className={clsx(
                      'w-4.5 h-4.5 rounded border-2 flex items-center justify-center transition-all',
                      selected.has(s.query)
                        ? 'bg-blue-600 border-blue-600'
                        : 'border-[var(--clay-300)] bg-white'
                    )} style={{ width: 18, height: 18 }}>
                      {selected.has(s.query) && <Check className="w-3 h-3 text-white" />}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-[var(--clay-800)]">{s.query}</span>
                      <span className={clsx(
                        'text-[10px] px-2 py-0.5 rounded-full font-medium',
                        categoryConfig[s.category]?.color || 'bg-gray-50 text-gray-600'
                      )}>
                        {categoryConfig[s.category]?.label || s.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1.5">
                      <span className="text-[11px] text-[var(--clay-400)]">{s.impressions.toLocaleString()} impr.</span>
                      <span className="text-[11px] text-[var(--clay-400)]">Pos. {s.position}</span>
                      <span className="text-[11px] text-[var(--clay-400)]">{s.ctr}% CTR</span>
                      {s.signals.slice(0, 2).map((sig) => (
                        <span key={sig} className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--clay-100)] text-[var(--clay-500)]">
                          {sig}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Score */}
                  <div className="flex-shrink-0">
                    <div className={clsx(
                      'text-xs font-bold tabular-nums px-2 py-1 rounded-lg',
                      s.score >= 60 ? 'bg-green-50 text-green-700' :
                      s.score >= 35 ? 'bg-amber-50 text-amber-700' :
                      'bg-[var(--clay-50)] text-[var(--clay-500)]'
                    )}>
                      {s.score}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--clay-100)] bg-[var(--clay-50)]/50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--clay-500)]">
              {selected.size} of {suggestions.length} selected
            </span>
            <button
              onClick={toggleAll}
              className="text-xs text-blue-600 hover:text-blue-800 font-medium transition-colors"
            >
              {selected.size === filteredSuggestions.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <button
            onClick={handleAdd}
            disabled={adding || selected.size === 0}
            className={clsx(
              'px-5 py-2 text-sm font-medium rounded-lg transition-all flex items-center gap-2',
              adding || selected.size === 0
                ? 'bg-[var(--clay-200)] text-[var(--clay-400)] cursor-not-allowed'
                : 'bg-[var(--clay-800)] text-white hover:bg-[var(--clay-900)]'
            )}
          >
            {adding && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {adding ? 'Adding...' : `Add Selected & Scan (${selected.size})`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Page Component ──────────────────────────────────────────────────────
export default function PromptsPage() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [scanningIds, setScanningIds] = useState<Set<string>>(new Set());
  const [scanningAll, setScanningAll] = useState(false);
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [gscBannerDismissed, setGscBannerDismissed] = useState(false);

  // GSC suggestions state
  const [gscLoading, setGscLoading] = useState(false);
  const [showGscModal, setShowGscModal] = useState(false);
  const [gscSuggestions, setGscSuggestions] = useState<GSCSuggestion[]>([]);
  const [gscMeta, setGscMeta] = useState<GSCSuggestResponse['meta'] | null>(null);
  const [gscError, setGscError] = useState<string | null>(null);

  const openDetail = async (id: string) => {
    setSelectedPromptId(id);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await api.fetch(`/api/dashboard/prompts/detail?id=${id}`);
      const json = await res.json();
      setDetailData(json);
    } catch {} finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setSelectedPromptId(null);
    setDetailData(null);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const res = await api.fetch('/api/dashboard/prompts');
      const json = await res.json();
      setData(json);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await api.fetch('/api/dashboard/prompts', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        await fetchData();
      }
    } catch {
      // ignore
    } finally {
      setDeletingId(null);
    }
  };

  // Scan a prompt through LLMs
  const scanPrompt = async (promptId: string) => {
    setScanningIds((prev) => new Set(prev).add(promptId));
    try {
      const res = await api.fetch('/api/scan/prompt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promptId }),
      });
      if (res.ok) {
        await fetchData();
      }
    } catch {
      // ignore
    } finally {
      setScanningIds((prev) => {
        const next = new Set(prev);
        next.delete(promptId);
        return next;
      });
    }
  };

  // Auto-scan newly created prompts
  const handleCreated = async () => {
    await fetchData();
    // Find user-created prompts with 0 mentions and scan them
    const freshData = await api.fetch('/api/dashboard/prompts').then(r => r.json());
    if (freshData?.prompts) {
      const unscanned = freshData.prompts.filter(
        (p: PromptData) => p.isUserCreated && p.mentionCount === 0 && p.score === 0
      );
      // Batch: 2 at a time to avoid server overload
      for (let i = 0; i < unscanned.length; i += 2) {
        const batch = unscanned.slice(i, i + 2);
        await Promise.all(batch.map((p: PromptData) => scanPrompt(p.id)));
      }
    }
  };

  // Scan all unscanned custom prompts
  const scanAllUnscanned = async () => {
    setScanningAll(true);
    try {
      const freshData = await api.fetch('/api/dashboard/prompts').then(r => r.json());
      if (freshData?.prompts) {
        const unscanned = freshData.prompts.filter(
          (p: PromptData) => p.isUserCreated && p.mentionCount === 0
        );
        for (let i = 0; i < unscanned.length; i += 2) {
          const batch = unscanned.slice(i, i + 2);
          await Promise.all(batch.map((p: PromptData) => scanPrompt(p.id)));
        }
      }
      await fetchData();
    } finally {
      setScanningAll(false);
    }
  };

  // Fetch GSC suggestions
  const fetchGscSuggestions = async () => {
    setGscLoading(true);
    setGscError(null);
    try {
      const res = await api.fetch('/api/integrations/gsc/suggest-prompts', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setGscError(json.error || json.message || 'Failed to fetch suggestions');
        return;
      }
      if (json.suggestions.length === 0) {
        setGscError('No suitable prompts found in your search data. This might mean your queries are too short, branded, or already being tracked.');
        return;
      }
      setGscSuggestions(json.suggestions);
      setGscMeta(json.meta);
      setShowGscModal(true);
    } catch {
      setGscError('Network error');
    } finally {
      setGscLoading(false);
    }
  };

  // Add selected GSC suggestions as prompts
  const handleAddGscSuggestions = async (queries: string[]) => {
    try {
      const res = await api.fetch('/api/dashboard/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompts: queries }),
      });
      if (res.ok) {
        setShowGscModal(false);
        await handleCreated();
      }
    } catch {
      // ignore
    }
  };

  // Build topic color map
  const topicColorMap = useMemo(() => {
    if (!data?.prompts) return new Map<string, typeof topicColors[0]>();
    const map = new Map<string, typeof topicColors[0]>();
    const keywords = [...new Set(data.prompts.map((p) => p.keyword))];
    keywords.forEach((kw, i) => {
      map.set(kw, topicColors[i % topicColors.length]);
    });
    return map;
  }, [data?.prompts]);

  const filtered = useMemo(() => {
    if (!data?.prompts) return [];
    return data.prompts.filter((p) => {
      if (activeFilter && p.funnelStage !== activeFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        if (!p.query.toLowerCase().includes(s) && !p.keyword.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [data?.prompts, activeFilter, search]);

  const summary = data?.summary;
  const gscConnected = data?.gscConnected ?? false;

  // ─── GSC Banner ───────────────────────────────────────────────────────
  const GscBanner = () => {
    if (gscConnected || gscBannerDismissed) return null;
    return (
      <div className="flex items-center justify-between px-5 py-3.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
            <Search className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--clay-800)]">
              Connect Google Search Console to discover high-value prompts
            </p>
            <p className="text-xs text-[var(--clay-500)] mt-0.5">
              We&apos;ll analyze your search queries to find prompts most likely to appear in AI conversations
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 ml-4">
          <button
            onClick={() => setGscBannerDismissed(true)}
            className="p-1.5 rounded-lg hover:bg-blue-100 transition-colors text-[var(--clay-400)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <a
            href="/dashboard/integrations"
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-100 hover:bg-blue-200 rounded-lg transition-colors"
          >
            Connect GSC
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  };

  // ─── Loading ───────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-lg font-semibold text-[var(--clay-900)]">Tracked Prompts</h1>
        <div className="skeleton h-10 w-full rounded-xl" />
        <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
          <div className="space-y-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="skeleton h-9 w-9 rounded-full flex-shrink-0" />
                <div className="skeleton h-4 flex-1 rounded" />
                <div className="skeleton h-4 w-16 rounded" />
                <div className="skeleton h-4 w-20 rounded" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Empty ─────────────────────────────────────────────────────────────
  if (!summary || !data?.prompts.length) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-[var(--clay-900)]">Tracked Prompts</h1>
          <div className="flex items-center gap-2">
            {gscConnected && (
              <button
                onClick={fetchGscSuggestions}
                disabled={gscLoading}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[var(--clay-700)] bg-white border border-[var(--clay-200)] rounded-lg hover:bg-[var(--clay-50)] hover:border-[var(--clay-300)] transition-colors"
              >
                {gscLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-amber-500" />
                )}
                {gscLoading ? 'Analyzing...' : 'Suggest from GSC'}
              </button>
            )}
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[var(--clay-800)] text-white rounded-lg hover:bg-[var(--clay-900)] transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create Prompts
            </button>
          </div>
        </div>

        <GscBanner />

        {gscError && (
          <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-100 text-sm text-red-700 flex items-center justify-between">
            <span>{gscError}</span>
            <button onClick={() => setGscError(null)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="bg-white rounded-xl border border-[var(--clay-200)] p-12">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-[var(--clay-50)] flex items-center justify-center mb-4">
              <MessageSquare className="w-8 h-8 text-[var(--clay-300)]" />
            </div>
            <h2 className="text-lg font-semibold text-[var(--clay-800)] mb-2">No prompts tracked yet</h2>
            <p className="text-sm text-[var(--clay-500)] max-w-md mb-6">
              Add prompts to track how your brand appears across AI engines, or run a scan to discover them automatically.
            </p>
            <div className="flex items-center gap-3">
              {gscConnected && (
                <button
                  onClick={fetchGscSuggestions}
                  disabled={gscLoading}
                  className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[var(--clay-700)] bg-white border border-[var(--clay-200)] rounded-lg hover:bg-[var(--clay-50)] transition-colors"
                >
                  {gscLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-500" />
                  )}
                  {gscLoading ? 'Analyzing...' : 'Suggest from Search Console'}
                </button>
              )}
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[var(--clay-800)] text-white rounded-lg hover:bg-[var(--clay-900)] transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create Your First Prompt
              </button>
            </div>
          </div>
        </div>

        <CreatePromptModal
          open={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
        />
        {showGscModal && gscMeta && (
          <GSCSuggestionsModal
            open={showGscModal}
            onClose={() => setShowGscModal(false)}
            suggestions={gscSuggestions}
            meta={gscMeta}
            onAdd={handleAddGscSuggestions}
          />
        )}
      </div>
    );
  }

  const { funnelDistribution } = summary;
  const total = summary.total || 1;

  // Funnel bar percentages
  const funnelEntries = Object.entries(funnelConfig)
    .filter(([key]) => (funnelDistribution[key] || 0) > 0)
    .map(([key, config]) => ({
      key,
      count: funnelDistribution[key] || 0,
      pct: Math.round(((funnelDistribution[key] || 0) / total) * 100),
      ...config,
    }));

  /* --- Detail View --- */
  if (selectedPromptId) {
    return (
      <div className="space-y-6">
        <button onClick={closeDetail} className="flex items-center gap-2 text-sm text-[var(--clay-500)] hover:text-[var(--clay-700)] transition-colors">
          <ArrowLeft className="w-4 h-4" />
          All Prompts
        </button>

        {detailLoading ? (
          <div className="space-y-4">
            <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <div className="skeleton h-5 w-40 mb-3" />
              <div className="skeleton h-8 w-full mb-4" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {[1, 2].map((i) => (
                <div key={i} className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                  <div className="skeleton h-5 w-48 mb-4" />
                  <div className="skeleton h-32 w-full" />
                </div>
              ))}
            </div>
          </div>
        ) : detailData ? (
          <>
            {/* Prompt Header */}
            <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
              <div className="text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider mb-2">PROMPT</div>
              <h2 className="text-lg font-semibold text-[var(--clay-900)] mb-3">{detailData.prompt.query}</h2>
              {detailData.prompt.funnelStage && (
                <span className={clsx(
                  "inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium",
                  funnelConfig[detailData.prompt.funnelStage]?.color || "bg-gray-50 text-gray-600"
                )}>
                  <span className={clsx("w-1.5 h-1.5 rounded-full", funnelConfig[detailData.prompt.funnelStage]?.dotColor || "bg-gray-400")} />
                  {funnelConfig[detailData.prompt.funnelStage]?.label || detailData.prompt.funnelStage}
                </span>
              )}
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                <div className="text-xs text-[var(--clay-500)] mb-1">Mentions</div>
                <div className="text-2xl font-bold text-[var(--clay-900)]">{detailData.totalMentions}</div>
                <div className="text-[10px] text-[var(--clay-400)]">({detailData.totalMentions > 0 ? ((detailData.totalSources / detailData.totalMentions) * 100).toFixed(0) : 0}%)</div>
              </div>
              <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                <div className="text-xs text-[var(--clay-500)] mb-1">Sources</div>
                <div className="text-2xl font-bold text-[var(--clay-900)]">{detailData.totalSources}</div>
                <div className="text-[10px] text-[var(--clay-400)]">({detailData.totalMentions > 0 ? ((detailData.totalSources / detailData.totalMentions) * 100).toFixed(0) : 0}%)</div>
              </div>
              <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                <div className="text-xs text-[var(--clay-500)] mb-1">Avg Position</div>
                <div className="text-2xl font-bold text-[var(--clay-900)]">{detailData.prompt.avgPosition ? `#${detailData.prompt.avgPosition.toFixed(1)}` : "—"}</div>
              </div>
              <div className="bg-white rounded-xl p-4 border border-[var(--clay-200)]">
                <div className="text-xs text-[var(--clay-500)] mb-1">Platforms</div>
                <div className="text-2xl font-bold text-[var(--clay-900)]">{detailData.platforms.length}</div>
              </div>
            </div>

            {/* Platform + Brand Rankings */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Performance by Platform */}
              <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-base font-semibold text-[var(--clay-800)]">Performance by Platform</h3>
                  <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
                </div>
                <p className="text-xs text-[var(--clay-500)] mb-4">Mentions and branded sources per AI engine</p>

                <div className="space-y-3">
                  {detailData.platforms.map((p: any) => (
                    <div key={p.name} className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[var(--clay-100)] flex items-center justify-center text-[10px] font-bold text-[var(--clay-500)] flex-shrink-0">
                        {p.name.charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-[var(--clay-800)]">{p.name}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="flex-1 h-2 bg-[var(--clay-100)] rounded-full overflow-hidden">
                            <div className="h-full bg-[var(--clay-600)] rounded-full" style={{ width: `${p.presence}%` }} />
                          </div>
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-[var(--clay-800)] tabular-nums w-8 text-right">{p.mentions}</div>
                      <div className="text-xs text-[var(--clay-500)] w-14 text-right">{p.presence}%</div>
                    </div>
                  ))}
                  {detailData.platforms.length === 0 && (
                    <div className="text-center py-6 text-sm text-[var(--clay-400)]">No platform data</div>
                  )}
                </div>
              </div>

              {/* Brand Rankings */}
              <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-base font-semibold text-[var(--clay-800)]">Brand Rankings</h3>
                  <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
                </div>
                <p className="text-xs text-[var(--clay-500)] mb-4">Brands appearing in AI responses</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[var(--clay-500)] border-b border-[var(--clay-100)]">
                        <th className="pb-2 font-medium text-xs w-8">#</th>
                        <th className="pb-2 font-medium text-xs">BRAND</th>
                        <th className="pb-2 font-medium text-xs text-right">MENTIONS</th>
                        <th className="pb-2 font-medium text-xs text-right">SOURCES</th>
                        <th className="pb-2 font-medium text-xs text-right">POSITION</th>
                        <th className="pb-2 font-medium text-xs text-right">VISIBILITY</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailData.brands.slice(0, 10).map((b: any, i: number) => {
                        const brandName = b.domain.replace(/^www\./, "").split(".")[0];
                        return (
                          <tr key={b.domain} className="border-b border-[var(--clay-50)]">
                            <td className="py-2.5 text-[var(--clay-500)] text-xs">{i + 1}</td>
                            <td className="py-2.5">
                              <div className="flex items-center gap-2">
                                <img src={`https://www.google.com/s2/favicons?domain=${b.domain}&sz=32`} alt="" className="w-5 h-5 rounded" />
                                <span className="font-medium text-[var(--clay-800)] text-sm truncate max-w-[120px]">
                                  {brandName.charAt(0).toUpperCase() + brandName.slice(1)}
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 text-right text-[var(--clay-700)]">{b.mentions}</td>
                            <td className="py-2.5 text-right text-[var(--clay-700)]">{b.sources}</td>
                            <td className="py-2.5 text-right text-[var(--clay-700)]">{b.avgPosition ? `#${b.avgPosition}` : "—"}</td>
                            <td className="py-2.5 text-right font-semibold text-[var(--clay-800)]">{b.visibility}%</td>
                          </tr>
                        );
                      })}
                      {detailData.brands.length === 0 && (
                        <tr><td colSpan={6} className="py-6 text-center text-sm text-[var(--clay-400)]">No brand data</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Response History */}
            {detailData.responses.length > 0 && (() => {
              const deduped = detailData.responses.filter((r: any, i: number, arr: any[]) => {
                const key = (r.llm || '') + '|' + (r.snippet || '').slice(0, 100);
                return arr.findIndex((x: any) => ((x.llm || '') + '|' + (x.snippet || '').slice(0, 100)) === key) === i;
              });
              return (
              <div className="bg-white rounded-xl p-6 border border-[var(--clay-200)]">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-base font-semibold text-[var(--clay-800)]">Response History</h3>
                  <Info className="w-3.5 h-3.5 text-[var(--clay-400)]" />
                </div>
                <p className="text-xs text-[var(--clay-500)] mb-4">AI responses over time</p>

                <div className="space-y-6">
                  {deduped.slice(0, 10).map((r: any) => {
                    // Extract citation URLs from pages array or from snippet
                    const citedPages: string[] = r.pages || [];
                    // Also extract URLs from snippet text
                    const snippetUrls = (r.snippet || '').match(/https?:\/\/[^\s)]+/g) || [];
                    const allCitations = [...new Set([...citedPages, ...snippetUrls])];

                    return (
                    <div key={r.id} className="border border-[var(--clay-100)] rounded-xl overflow-hidden">
                      {/* Header bar */}
                      <div className="flex items-center justify-between px-5 py-3 bg-[var(--clay-50)]/50 border-b border-[var(--clay-100)]">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-[var(--clay-100)] flex items-center justify-center text-[9px] font-bold text-[var(--clay-500)]">
                            {(r.llm || "AI").charAt(0)}
                          </div>
                          <span className="text-sm font-medium text-[var(--clay-800)]">{r.llm || "AI Engine"}</span>
                          {r.domain && <span className="text-xs text-[var(--clay-400)]">mentioned <span className="font-medium text-[var(--clay-600)]">{r.domain}</span></span>}
                        </div>
                        <div className="flex items-center gap-2">
                          {r.sentiment && (
                            <span className={clsx(
                              "text-[10px] px-2 py-0.5 rounded-full font-medium",
                              r.sentiment === "positive" ? "bg-green-50 text-green-700" :
                              r.sentiment === "negative" ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-600"
                            )}>
                              {r.sentiment}
                            </span>
                          )}
                          <span className="text-[10px] text-[var(--clay-400)]">
                            {new Date(r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </span>
                        </div>
                      </div>

                      <div className="p-5">
                        {/* Query bubble */}
                        <div className="flex justify-end mb-4">
                          <div className="bg-[var(--clay-600)] rounded-2xl rounded-br-sm px-4 py-2.5 max-w-md">
                            <p className="text-sm text-white">{r.query}</p>
                          </div>
                        </div>

                        {/* AI Response */}
                        <div className="flex gap-3">
                          <div className="w-6 h-6 rounded-md bg-[var(--clay-100)] flex items-center justify-center text-[9px] font-bold text-[var(--clay-500)] flex-shrink-0 mt-0.5">
                            {(r.llm || "AI").charAt(0)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="text-xs font-medium text-[var(--clay-600)] mb-2 block">{r.llm || "AI"}</span>
                            <div className="max-h-80 overflow-y-auto">
                              <SnippetRenderer text={r.snippet} />
                            </div>

                            {/* Citation links */}
                            {allCitations.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-[var(--clay-100)]">
                                <div className="text-[10px] font-medium text-[var(--clay-400)] uppercase tracking-wider mb-2">Citations</div>
                                <div className="space-y-1">
                                  {allCitations.map((url: string, ci: number) => (
                                    <a key={ci} href={url} target="_blank" rel="noopener noreferrer"
                                      className="flex items-center gap-2 text-xs text-blue-600 hover:text-blue-800 hover:underline py-0.5 group">
                                      <img src={`https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=16`} alt="" className="w-3.5 h-3.5 rounded-sm" />
                                      <span className="truncate">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                                      <svg className="w-3 h-3 opacity-0 group-hover:opacity-100 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" /></svg>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
              );
            })()}
          </>
        ) : (
          <div className="bg-white rounded-xl p-12 border border-[var(--clay-200)] text-center">
            <p className="text-sm text-[var(--clay-400)]">Failed to load prompt details</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-[var(--clay-900)]">Tracked Prompts</h1>
        <div className="flex items-center gap-2">
          {gscConnected && (
            <button
              onClick={fetchGscSuggestions}
              disabled={gscLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-[var(--clay-700)] bg-white border border-[var(--clay-200)] rounded-lg hover:bg-[var(--clay-50)] hover:border-[var(--clay-300)] transition-colors"
            >
              {gscLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-500" />
              )}
              {gscLoading ? 'Analyzing...' : 'Suggest from GSC'}
            </button>
          )}
          {(() => {
            const unscannedCount = (data?.prompts || []).filter(p => p.isUserCreated && p.mentionCount === 0).length;
            return unscannedCount > 0 ? (
              <button
                onClick={scanAllUnscanned}
                disabled={scanningAll || scanningIds.size > 0}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-emerald-200 text-emerald-700 bg-emerald-50 rounded-lg hover:bg-emerald-100 transition-colors disabled:opacity-50"
              >
                {scanningAll || scanningIds.size > 0 ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                {scanningAll || scanningIds.size > 0 ? 'Scanning...' : `Scan ${unscannedCount} Unscanned`}
              </button>
            ) : null;
          })()}
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[var(--clay-800)] text-white rounded-lg hover:bg-[var(--clay-900)] transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create Prompts
          </button>
        </div>
      </div>

      {/* GSC Banner (when not connected) */}
      <GscBanner />

      {/* GSC Error */}
      {gscError && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-100 text-sm text-red-700 flex items-center justify-between">
          <span>{gscError}</span>
          <button onClick={() => setGscError(null)} className="text-red-400 hover:text-red-600"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Funnel Distribution Bar */}
      <div>
        <div className="flex h-3 rounded-full overflow-hidden">
          {funnelEntries.map((entry) => (
            <div
              key={entry.key}
              className={clsx('h-full first:rounded-l-full last:rounded-r-full', entry.barColor)}
              style={{ width: `${entry.pct}%` }}
            />
          ))}
        </div>
        <div className="flex items-center gap-5 mt-2.5">
          {funnelEntries.map((entry) => (
            <div key={entry.key} className="flex items-center gap-1.5">
              <span className={clsx('w-2.5 h-2.5 rounded-full', entry.dotColor)} />
              <span className="text-xs text-[var(--clay-600)]">
                {entry.label}: <span className="font-semibold">{entry.count}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          {/* Search */}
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

          {/* Filter buttons */}
          <div className="flex gap-1">
            <button
              onClick={() => setActiveFilter(null)}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                !activeFilter
                  ? 'bg-[var(--clay-800)] text-white'
                  : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)]'
              )}
            >
              All tracked
            </button>
            {funnelEntries.map((entry) => (
              <button
                key={entry.key}
                onClick={() => setActiveFilter(activeFilter === entry.key ? null : entry.key)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors',
                  activeFilter === entry.key
                    ? 'bg-[var(--clay-800)] text-white'
                    : 'text-[var(--clay-500)] hover:bg-[var(--clay-50)]'
                )}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-[var(--clay-400)]">
          Prompts ({filtered.length})
        </div>
      </div>

      {/* Prompts Table */}
      <div className="bg-white rounded-xl border border-[var(--clay-200)]">
        {/* Column headers */}
        <div className="grid grid-cols-[40px_44px_1fr_160px_70px_70px_120px_36px] items-center px-5 py-2.5 border-b border-[var(--clay-100)] bg-[var(--clay-50)]/50 text-xs font-medium text-[var(--clay-500)] uppercase tracking-wider">
          <div></div>
          <div></div>
          <div>Prompt</div>
          <div>Topic</div>
          <div className="text-right">Mentions</div>
          <div className="text-right">Avg Pos.</div>
          <div className="text-right">Top Brands</div>
          <div></div>
        </div>

        {/* Rows */}
        <div className="divide-y divide-[var(--clay-100)]">
          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <Search className="w-8 h-8 text-[var(--clay-200)] mx-auto mb-3" />
              <p className="text-sm text-[var(--clay-400)]">No prompts match your search</p>
            </div>
          ) : (
            filtered.map((p, idx) => {
              const topicColor = topicColorMap.get(p.keyword) || topicColors[0];
              const statusDot = getStatusDot(p.mentionRate);

              return (
                <div
                  key={p.id}
                  onClick={() => openDetail(p.id)}
                  className="grid grid-cols-[40px_44px_1fr_160px_70px_70px_120px_36px] items-center px-5 py-3 hover:bg-[var(--clay-50)] transition-colors group cursor-pointer"
                >
                  {/* Row number */}
                  <div className="text-xs text-[var(--clay-400)] tabular-nums">{idx + 1}</div>

                  {/* Score ring */}
                  <div>
                    <ScoreRing score={p.score} />
                  </div>

                  {/* Prompt text + status dot + user badge */}
                  <div className="flex items-center gap-2.5 min-w-0 pr-4">
                    <span className="text-sm text-[var(--clay-800)] truncate">{p.query}</span>
                    <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', statusDot)} />
                    {p.isUserCreated && (
                      scanningIds.has(p.id) ? (
                        <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-600 font-medium flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Scanning...
                        </span>
                      ) : (
                        <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 font-medium">
                          Custom
                        </span>
                      )
                    )}
                  </div>

                  {/* Topic */}
                  <div className="min-w-0">
                    <span className={clsx(
                      'inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-full font-medium max-w-full',
                      topicColor.bg, topicColor.text
                    )}>
                      <span className={clsx('w-1.5 h-1.5 rounded-full flex-shrink-0', topicColor.dot)} />
                      <span className="truncate">{truncateKeyword(p.keyword)}</span>
                    </span>
                  </div>

                  {/* Mentions count + mini bar */}
                  <div className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="w-10 h-2 bg-[var(--clay-100)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[var(--clay-500)] rounded-full"
                          style={{ width: `${p.score}%` }}
                        />
                      </div>
                      <span className="text-sm font-medium text-[var(--clay-800)] tabular-nums w-4 text-right">
                        {p.mentionCount}
                      </span>
                    </div>
                  </div>

                  {/* Avg Position */}
                  <div className="text-sm text-[var(--clay-600)] text-right tabular-nums">
                    {p.avgPosition ? `#${p.avgPosition.toFixed(1)}` : '—'}
                  </div>

                  {/* Top Brands (favicons) */}
                  <div className="flex items-center justify-end gap-0.5">
                    {p.competitors.slice(0, 3).map((comp) => (
                      <img
                        key={comp}
                        src={`https://www.google.com/s2/favicons?domain=${comp}&sz=32`}
                        alt={comp}
                        title={comp}
                        className="w-5 h-5 rounded-sm"
                      />
                    ))}
                    {p.competitors.length > 3 && (
                      <span className="text-[10px] text-[var(--clay-400)] ml-1">
                        +{p.competitors.length - 3}
                      </span>
                    )}
                    {p.competitors.length === 0 && (
                      <span className="text-xs text-[var(--clay-300)]">—</span>
                    )}
                  </div>

                  {/* Scan + Delete buttons (only for user-created prompts) */}
                  <div className="flex items-center justify-center gap-1">
                    {p.isUserCreated && p.mentionCount === 0 && !scanningIds.has(p.id) && (
                      <button
                        onClick={(e) => { e.stopPropagation(); scanPrompt(p.id); }}
                        className="p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-emerald-50 text-[var(--clay-300)] hover:text-emerald-600 transition-all"
                        title="Scan this prompt"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {p.isUserCreated && (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }}
                        disabled={deletingId === p.id}
                        className="p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-red-50 text-[var(--clay-300)] hover:text-red-500 transition-all"
                        title="Remove prompt"
                      >
                        {deletingId === p.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {filtered.length > 0 && (
          <div className="px-5 py-3 border-t border-[var(--clay-100)] bg-[var(--clay-50)]/50">
            <p className="text-xs text-[var(--clay-400)]">
              Showing all {filtered.length} prompts
            </p>
          </div>
        )}
      </div>

      {/* Create Prompt Modal */}
      <CreatePromptModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={handleCreated}
      />

      {/* GSC Suggestions Modal */}
      {showGscModal && gscMeta && (
        <GSCSuggestionsModal
          open={showGscModal}
          onClose={() => setShowGscModal(false)}
          suggestions={gscSuggestions}
          meta={gscMeta}
          onAdd={handleAddGscSuggestions}
        />
      )}
    </div>
  );
}
