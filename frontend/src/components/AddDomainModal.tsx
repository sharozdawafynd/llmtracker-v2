import { useState, useEffect, useRef } from 'react';
import {
  Globe,
  Building2,
  Users,
  X,
  Loader2,
  ArrowLeft,
  ArrowRight,
  Zap,
  Plus,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../api';

interface AddDomainModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (workspace: { id: string; name: string; domain: string }) => void;
}

function getFaviconUrl(domain: string): string | null {
  const clean = domain.replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
  if (!clean || !clean.includes('.')) return null;
  return `https://www.google.com/s2/favicons?domain=${clean}&sz=64`;
}

export default function AddDomainModal({ open, onClose, onCreated }: AddDomainModalProps) {
  const [step, setStep] = useState(0);
  const [domain, setDomain] = useState('');
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [faviconError, setFaviconError] = useState(false);
  const [competitors, setCompetitors] = useState(['', '', '', '', '']);
  const [suggesting, setSuggesting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (open) {
      setStep(0);
      setDomain('');
      setName('');
      setNameEdited(false);
      setFaviconError(false);
      setCompetitors(['', '', '', '', '']);
      setSuggesting(false);
      setCreating(false);
      setError('');
    }
  }, [open]);

  // Auto-suggest name from domain
  useEffect(() => {
    if (domain && !nameEdited) {
      const clean = domain
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\.[^.]+$/, '');
      if (clean) {
        setName(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    }
  }, [domain, nameEdited]);

  // Reset favicon error on domain change
  useEffect(() => {
    setFaviconError(false);
    setError('');
  }, [domain]);

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const fetchCompetitors = async () => {
    if (!domain.trim()) return;
    if (abortRef.current) abortRef.current.abort();

    const controller = new AbortController();
    abortRef.current = controller;
    setSuggesting(true);

    try {
      const res = await api.fetch('/api/onboarding/suggest-competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: domain.trim() }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (data.competitors?.length) {
        const filled = [...data.competitors.slice(0, 5)];
        while (filled.length < 5) filled.push('');
        setCompetitors(filled);
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        // silently fail
      }
    } finally {
      setSuggesting(false);
      abortRef.current = null;
    }
  };

  const handleContinue = () => {
    if (!domain.trim()) return;
    setStep(1);
    // Start fetching competitors in background
    fetchCompetitors();
  };

  const handleCreate = async () => {
    if (!domain.trim()) return;
    setCreating(true);
    setError('');

    try {
      const res = await api.fetch('/api/workspace/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: domain.trim(),
          name: name.trim() || domain.trim(),
          competitors: competitors.filter((c) => c.trim()),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        onCreated(data.workspace);
      } else {
        const err = await res.json();
        setError(err.error || 'Failed to create workspace');
      }
    } catch {
      setError('Failed to create workspace');
    } finally {
      setCreating(false);
    }
  };

  if (!open) return null;

  const faviconUrl = getFaviconUrl(domain);
  const showFavicon = faviconUrl && !faviconError && domain.includes('.');

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />

      {/* Modal */}
      <div
        ref={modalRef}
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden"
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-[var(--clay-400)] hover:text-[var(--clay-600)] z-10"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="p-8">
          {/* Step 1: Domain */}
          {step === 0 && (
            <div>
              <h2 className="text-xl font-bold text-[var(--clay-900)] mb-2">
                Add a new domain
              </h2>
              <p className="text-sm text-[var(--clay-500)] mb-8">
                Enter the website domain you want to track
              </p>

              <div className="space-y-4">
                <div className="relative">
                  {showFavicon ? (
                    <img
                      src={faviconUrl}
                      alt=""
                      width={20}
                      height={20}
                      className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 rounded-sm"
                      onError={() => setFaviconError(true)}
                    />
                  ) : (
                    <Globe className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--clay-400)]" />
                  )}
                  <input
                    type="text"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full pl-12 pr-4 py-3.5 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] placeholder-[var(--clay-400)] focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent"
                    autoFocus
                    onKeyDown={(e) => e.key === 'Enter' && handleContinue()}
                  />
                </div>

                <p className="text-xs text-[var(--clay-400)] text-center">
                  You can include paths like example.com/uk
                </p>

                <div className="relative">
                  <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--clay-400)]" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameEdited(true);
                    }}
                    placeholder="Workspace name (optional)"
                    className="w-full pl-12 pr-4 py-3.5 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] placeholder-[var(--clay-400)] focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent"
                    onKeyDown={(e) => e.key === 'Enter' && handleContinue()}
                  />
                </div>
              </div>

              {error && (
                <p className="text-sm text-red-600 mt-3">{error}</p>
              )}

              <div className="flex items-center justify-end gap-3 mt-8">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 text-sm font-medium text-[var(--clay-600)] hover:text-[var(--clay-800)] rounded-xl hover:bg-[var(--clay-50)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleContinue}
                  disabled={!domain.trim()}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[var(--clay-600)] text-white rounded-xl text-sm font-medium hover:bg-[var(--clay-700)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Competitors */}
          {step === 1 && (
            <div>
              <h2 className="text-xl font-bold text-[var(--clay-900)] mb-2">
                Add competitors
              </h2>
              <div className="flex items-center gap-3 mb-6">
                <p className="text-sm text-[var(--clay-500)]">
                  Competitors to compare against
                </p>
                {suggesting ? (
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--clay-400)] px-3 py-1.5 whitespace-nowrap">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Suggesting...
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={fetchCompetitors}
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--clay-600)] bg-[var(--clay-100)] hover:bg-[var(--clay-200)] px-3 py-1.5 rounded-full transition-colors whitespace-nowrap"
                  >
                    <Zap className="w-3 h-3" />
                    {competitors.some((c) => c.trim()) ? 'Re-suggest' : 'AI Suggest'}
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {competitors.map((comp, i) => (
                  <div key={i} className="relative">
                    {comp && comp.includes('.') ? (
                      <img
                        src={`https://www.google.com/s2/favicons?domain=${comp}&sz=32`}
                        alt=""
                        width={16}
                        height={16}
                        className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 rounded-sm"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <Users className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--clay-400)]" />
                    )}
                    <input
                      type="text"
                      value={comp}
                      onChange={(e) => {
                        const next = [...competitors];
                        next[i] = e.target.value;
                        setCompetitors(next);
                      }}
                      placeholder={`Competitor ${i + 1}${i < 3 ? '' : ' (optional)'}`}
                      className="w-full pl-11 pr-10 py-3 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] placeholder-[var(--clay-400)] focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent text-sm"
                    />
                    {comp && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...competitors];
                          next[i] = '';
                          setCompetitors(next);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--clay-400)] hover:text-[var(--clay-600)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {error && (
                <p className="text-sm text-red-600 mt-3">{error}</p>
              )}

              <div className="flex items-center justify-between mt-8">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="flex items-center gap-2 text-sm font-medium text-[var(--clay-600)] hover:text-[var(--clay-800)]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleCreate}
                  disabled={creating}
                  className="flex items-center gap-2 px-5 py-2.5 bg-[var(--clay-600)] text-white rounded-xl text-sm font-medium hover:bg-[var(--clay-700)] transition-colors disabled:opacity-50"
                >
                  {creating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      Add Domain
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
