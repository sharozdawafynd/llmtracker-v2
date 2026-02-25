import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth-context';
import { api } from '../api';
import {
  Globe,
  Building2,
  MapPin,
  Users,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Check,
  Zap,
  X,
  ChevronDown,
  Search,
} from 'lucide-react';
import clsx from 'clsx';


const countries = [
  { value: 'US', label: 'United States' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'CA', label: 'Canada' },
  { value: 'AU', label: 'Australia' },
  { value: 'DE', label: 'Germany' },
  { value: 'FR', label: 'France' },
  { value: 'IN', label: 'India' },
  { value: 'BR', label: 'Brazil' },
  { value: 'JP', label: 'Japan' },
  { value: 'KR', label: 'South Korea' },
  { value: 'SG', label: 'Singapore' },
  { value: 'AE', label: 'United Arab Emirates' },
  { value: 'SA', label: 'Saudi Arabia' },
  { value: 'NL', label: 'Netherlands' },
  { value: 'SE', label: 'Sweden' },
  { value: 'NO', label: 'Norway' },
  { value: 'DK', label: 'Denmark' },
  { value: 'FI', label: 'Finland' },
  { value: 'ES', label: 'Spain' },
  { value: 'IT', label: 'Italy' },
  { value: 'PT', label: 'Portugal' },
  { value: 'PL', label: 'Poland' },
  { value: 'CH', label: 'Switzerland' },
  { value: 'AT', label: 'Austria' },
  { value: 'BE', label: 'Belgium' },
  { value: 'IE', label: 'Ireland' },
  { value: 'NZ', label: 'New Zealand' },
  { value: 'MX', label: 'Mexico' },
  { value: 'AR', label: 'Argentina' },
  { value: 'CL', label: 'Chile' },
  { value: 'CO', label: 'Colombia' },
  { value: 'ZA', label: 'South Africa' },
  { value: 'NG', label: 'Nigeria' },
  { value: 'EG', label: 'Egypt' },
  { value: 'KE', label: 'Kenya' },
  { value: 'IL', label: 'Israel' },
  { value: 'TR', label: 'Turkey' },
  { value: 'TH', label: 'Thailand' },
  { value: 'VN', label: 'Vietnam' },
  { value: 'PH', label: 'Philippines' },
  { value: 'ID', label: 'Indonesia' },
  { value: 'MY', label: 'Malaysia' },
  { value: 'CN', label: 'China' },
  { value: 'TW', label: 'Taiwan' },
  { value: 'HK', label: 'Hong Kong' },
  { value: 'PK', label: 'Pakistan' },
  { value: 'BD', label: 'Bangladesh' },
  { value: 'RO', label: 'Romania' },
  { value: 'CZ', label: 'Czech Republic' },
  { value: 'HU', label: 'Hungary' },
];

const brandReachOptions = [
  { value: 'local', label: 'Local' },
  { value: 'regional', label: 'Regional' },
  { value: 'national', label: 'National' },
  { value: 'international', label: 'International' },
  { value: 'global', label: 'Global' },
  { value: 'enterprise', label: 'Enterprise' },
];

const languages = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'ar', label: 'Arabic' },
];

const steps = [
  { icon: Globe, label: 'Brand URL' },
  { icon: Building2, label: 'Workspace' },
  { icon: MapPin, label: 'Settings' },
  { icon: Users, label: 'Competitors' },
];

function getFaviconUrl(domain: string): string | null {
  const clean = domain.replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
  if (!clean || !clean.includes('.')) return null;
  return `https://www.google.com/s2/favicons?domain=${clean}&sz=64`;
}

export default function OnboardingPage() {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<string>('');

  // Form state
  const [domain, setDomain] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [location, setLocation] = useState('US');
  const [language, setLanguage] = useState('en');
  const [brandReach, setBrandReach] = useState('national');
  const [competitors, setCompetitors] = useState(['', '', '', '', '']);
  const [suggesting, setSuggesting] = useState(false);
  const [workspaceEdited, setWorkspaceEdited] = useState(false);
  const [faviconError, setFaviconError] = useState(false);
  const [prefetchedDomain, setPrefetchedDomain] = useState('');

  // Ref to track the in-flight prefetch abort controller
  const prefetchAbort = useRef<AbortController | null>(null);
  // Ref to track if prefetch is done
  const prefetchDone = useRef(false);

  // Redirect: unauthenticated -> signin, already has workspaces -> dashboard
  useEffect(() => {
    if (status === 'unauthenticated') {
      navigate('/signin');
      return;
    }
    if (status === 'authenticated') {
      api.fetch('/api/workspace/list')
        .then((r) => r.json())
        .then((data) => {
          if (data.workspaces && data.workspaces.length > 0) {
            navigate('/dashboard', { replace: true });
          }
        })
        .catch(() => {});
    }
  }, [status, navigate]);

  // Auto-suggest workspace name from domain
  useEffect(() => {
    if (domain && !workspaceEdited) {
      const clean = domain
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\.[^.]+$/, '');
      if (clean) {
        setWorkspaceName(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    }
  }, [domain, workspaceEdited]);

  // Reset favicon error when domain changes
  useEffect(() => {
    setFaviconError(false);
  }, [domain]);

  // Eagerly prefetch competitors as soon as domain looks valid
  useEffect(() => {
    const trimmed = domain.trim();
    if (!trimmed.includes('.') || trimmed === prefetchedDomain) return;

    prefetchDone.current = false;
    const timer = setTimeout(() => {
      if (step === 0) {
        prefetchCompetitors(trimmed);
      }
    }, 1500);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain]);

  // Pre-fetch competitors
  const prefetchCompetitors = useCallback(async (d: string) => {
    if (!d.trim() || prefetchedDomain === d.trim()) return;
    if (prefetchDone.current) return;

    if (prefetchAbort.current) {
      prefetchAbort.current.abort();
    }

    const controller = new AbortController();
    prefetchAbort.current = controller;
    setSuggesting(true);

    try {
      const res = await api.fetch('/api/onboarding/suggest-competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: d }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (data.competitors?.length) {
        const filled = [...data.competitors.slice(0, 5)];
        while (filled.length < 5) filled.push('');
        setCompetitors(filled);
        setPrefetchedDomain(d.trim());
        prefetchDone.current = true;
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') {
        // silently fail
      }
    } finally {
      setSuggesting(false);
      prefetchAbort.current = null;
    }
  }, [prefetchedDomain]);

  // Poll scan status
  useEffect(() => {
    if (!scanId || !generating) return;
    const interval = setInterval(async () => {
      try {
        const res = await api.fetch(`/api/scan/status?scanId=${scanId}`);
        const data = await res.json();
        if (data.report?.status === 'completed') {
          setScanStatus('complete');
          clearInterval(interval);
          setTimeout(() => navigate('/dashboard/visibility'), 1500);
        } else if (data.report?.status === 'failed') {
          setScanStatus('failed');
          clearInterval(interval);
          setTimeout(() => navigate('/dashboard/visibility'), 2000);
        }
      } catch {
        // keep polling
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [scanId, generating, navigate]);

  const handleSubmit = async () => {
    setGenerating(true);
    setScanStatus('scanning');

    try {
      const res = await api.fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          workspaceName,
          location,
          language,
          brandReach,
          competitors: competitors.filter((c) => c.trim()),
        }),
      });

      const data = await res.json();
      if (data.scanId) {
        setScanId(data.scanId);
      } else {
        setTimeout(() => navigate('/dashboard/visibility'), 2000);
      }
    } catch {
      setScanStatus('failed');
      setTimeout(() => navigate('/dashboard/visibility'), 2000);
    }
  };

  const canProceed = () => {
    switch (step) {
      case 0:
        return domain.trim().length > 0;
      case 1:
        return workspaceName.trim().length > 0;
      case 2:
        return true;
      case 3:
        return competitors.filter((c) => c.trim()).length >= 1;
      default:
        return false;
    }
  };

  const suggestCompetitors = async () => {
    if (prefetchedDomain === domain.trim() && competitors.some((c) => c.trim())) return;
    setSuggesting(true);
    try {
      const res = await api.fetch('/api/onboarding/suggest-competitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain }),
      });
      const data = await res.json();
      if (data.competitors?.length) {
        const filled = [...data.competitors.slice(0, 5)];
        while (filled.length < 5) filled.push('');
        setCompetitors(filled);
        setPrefetchedDomain(domain.trim());
        prefetchDone.current = true;
      }
    } catch {
      // silently fail
    } finally {
      setSuggesting(false);
    }
  };

  const faviconUrl = getFaviconUrl(domain);
  const showFavicon = faviconUrl && !faviconError && domain.includes('.');

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--clay-50)] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--clay-500)]" />
      </div>
    );
  }

  // Generating screen
  if (generating) {
    return (
      <div className="min-h-screen bg-[var(--clay-50)] flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-[var(--clay-600)] rounded-2xl mb-6">
            <Zap className="w-8 h-8 text-white" />
          </div>
          <h2 className="text-2xl font-bold text-[var(--clay-900)] mb-3">
            {scanStatus === 'complete'
              ? 'Your report is ready!'
              : scanStatus === 'failed'
              ? 'Redirecting to dashboard...'
              : 'Generating your first report'}
          </h2>
          <p className="text-[var(--clay-500)] mb-8">
            {scanStatus === 'complete'
              ? 'Redirecting you to your dashboard...'
              : scanStatus === 'failed'
              ? 'Your scan will continue in the background.'
              : 'We\'re scanning AI engines for your brand. This may take a few minutes.'}
          </p>

          {scanStatus !== 'complete' && scanStatus !== 'failed' && (
            <div className="space-y-4">
              {['Configuring scan parameters', 'Querying ChatGPT & Gemini', 'Analyzing brand mentions', 'Calculating visibility score'].map(
                (label, i) => (
                  <div key={label} className="flex items-center gap-3 text-left">
                    <div
                      className={clsx(
                        'w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0',
                        i === 0
                          ? 'bg-green-100 text-green-600'
                          : 'bg-[var(--clay-100)] text-[var(--clay-400)]'
                      )}
                    >
                      {i === 0 ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : i === 1 ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span className="w-1.5 h-1.5 bg-[var(--clay-300)] rounded-full" />
                      )}
                    </div>
                    <span
                      className={clsx(
                        'text-sm',
                        i <= 1 ? 'text-[var(--clay-800)]' : 'text-[var(--clay-400)]'
                      )}
                    >
                      {label}
                    </span>
                  </div>
                )
              )}

              <button
                onClick={() => navigate('/dashboard/visibility')}
                className="mt-6 text-sm text-[var(--clay-500)] hover:text-[var(--clay-700)] underline"
              >
                Skip to dashboard — we&apos;ll notify you when ready
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--clay-50)] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--clay-200)]">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[var(--clay-600)] rounded-lg flex items-center justify-center">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <span className="font-semibold text-[var(--clay-900)]">LLM Tracker</span>
        </div>
        <div className="flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <div
                className={clsx(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium transition-colors',
                  i < step
                    ? 'bg-green-100 text-green-700'
                    : i === step
                    ? 'bg-[var(--clay-600)] text-white'
                    : 'bg-[var(--clay-200)] text-[var(--clay-500)]'
                )}
              >
                {i < step ? <Check className="w-4 h-4" /> : i + 1}
              </div>
              {i < steps.length - 1 && (
                <div
                  className={clsx(
                    'w-8 h-0.5',
                    i < step ? 'bg-green-300' : 'bg-[var(--clay-200)]'
                  )}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <form
          className="w-full max-w-lg"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canProceed()) return;
            if (step === 0) {
              if (!prefetchDone.current && !suggesting) {
                prefetchCompetitors(domain);
              }
              setStep(1);
            } else if (step < 3) {
              setStep(step + 1);
            } else {
              handleSubmit();
            }
          }}
        >
          {/* Step 1: Brand URL */}
          {step === 0 && (
            <div>
              <h2 className="text-2xl font-bold text-[var(--clay-900)] mb-2">
                What&apos;s your brand URL?
              </h2>
              <p className="text-[var(--clay-500)] mb-8">
                Enter the main website URL for your brand
              </p>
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
                  placeholder="yourbrand.com"
                  className="w-full pl-12 pr-4 py-3.5 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] placeholder-[var(--clay-400)] focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent"
                  autoFocus
                />
              </div>
            </div>
          )}

          {/* Step 2: Workspace Name */}
          {step === 1 && (
            <div>
              <h2 className="text-2xl font-bold text-[var(--clay-900)] mb-2">
                Name your workspace
              </h2>
              <p className="text-[var(--clay-500)] mb-8">
                This is how your brand will appear in the dashboard
              </p>
              <div className="relative">
                <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--clay-400)]" />
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => {
                    setWorkspaceName(e.target.value);
                    setWorkspaceEdited(true);
                  }}
                  placeholder="My Brand"
                  className="w-full pl-12 pr-4 py-3.5 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] placeholder-[var(--clay-400)] focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)] focus:border-transparent"
                  autoFocus
                />
              </div>
            </div>
          )}

          {/* Step 3: Location, Language, Brand Reach */}
          {step === 2 && (
            <div>
              <h2 className="text-2xl font-bold text-[var(--clay-900)] mb-2">
                Configure your settings
              </h2>
              <p className="text-[var(--clay-500)] mb-8">
                Help us tailor the scan to your market
              </p>

              <div className="space-y-6">
                <CountrySelect value={location} onChange={setLocation} />

                <div>
                  <label className="block text-sm font-medium text-[var(--clay-700)] mb-2">
                    Language
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {languages.map((lang) => (
                      <button
                        key={lang.value}
                        type="button"
                        onClick={() => setLanguage(lang.value)}
                        className={clsx(
                          'px-4 py-2 rounded-full text-sm font-medium transition-colors',
                          language === lang.value
                            ? 'bg-[var(--clay-600)] text-white'
                            : 'bg-white border border-[var(--clay-200)] text-[var(--clay-700)] hover:bg-[var(--clay-100)]'
                        )}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--clay-700)] mb-2">
                    Brand Reach
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {brandReachOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setBrandReach(opt.value)}
                        className={clsx(
                          'px-4 py-2 rounded-full text-sm font-medium transition-colors',
                          brandReach === opt.value
                            ? 'bg-[var(--clay-600)] text-white'
                            : 'bg-white border border-[var(--clay-200)] text-[var(--clay-700)] hover:bg-[var(--clay-100)]'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Competitors */}
          {step === 3 && (
            <div>
              <h2 className="text-2xl font-bold text-[var(--clay-900)] mb-2">
                Add your competitors
              </h2>
              <div className="flex items-center gap-3 mb-8">
                <p className="text-[var(--clay-500)]">
                  Add at least 1 competitor domain to compare against
                </p>
                {suggesting ? (
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--clay-400)] px-3 py-1.5 whitespace-nowrap">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Finding...
                  </span>
                ) : competitors.some((c) => c.trim()) ? (
                  <button
                    type="button"
                    onClick={suggestCompetitors}
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--clay-600)] bg-[var(--clay-100)] hover:bg-[var(--clay-200)] px-3 py-1.5 rounded-full transition-colors whitespace-nowrap"
                  >
                    <Zap className="w-3 h-3" />
                    Re-suggest
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={suggestCompetitors}
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--clay-600)] bg-[var(--clay-100)] hover:bg-[var(--clay-200)] px-3 py-1.5 rounded-full transition-colors whitespace-nowrap"
                  >
                    <Zap className="w-3 h-3" />
                    Suggest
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
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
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
                      placeholder={
                        i < 3
                          ? `Competitor ${i + 1} (required)`
                          : `Competitor ${i + 1} (optional)`
                      }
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
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between mt-10">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="flex items-center gap-2 text-[var(--clay-600)] hover:text-[var(--clay-800)] text-sm font-medium"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            ) : (
              <div />
            )}

            {step < 3 ? (
              <button
                type="submit"
                disabled={!canProceed()}
                className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-6 py-3 rounded-xl text-sm font-medium hover:bg-[var(--clay-700)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canProceed()}
                className="flex items-center gap-2 bg-[var(--clay-600)] text-white px-6 py-3 rounded-xl text-sm font-medium hover:bg-[var(--clay-700)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Generate Report
                <Zap className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function CountrySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = countries.filter((c) =>
    c.label.toLowerCase().includes(search.toLowerCase())
  );
  const selected = countries.find((c) => c.value === value);

  return (
    <div ref={ref} className="relative">
      <label className="block text-sm font-medium text-[var(--clay-700)] mb-2">
        Location
      </label>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white border border-[var(--clay-200)] rounded-xl text-[var(--clay-800)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--clay-500)]"
      >
        {selected?.label || 'Select country'}
        <ChevronDown className="w-4 h-4 text-[var(--clay-400)]" />
      </button>
      {open && (
        <div className="absolute z-10 mt-1 w-full bg-white border border-[var(--clay-200)] rounded-xl shadow-lg max-h-60 overflow-hidden">
          <div className="p-2 border-b border-[var(--clay-100)]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--clay-400)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search countries..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--clay-50)] rounded-lg focus:outline-none"
                autoFocus
              />
            </div>
          </div>
          <div className="overflow-y-auto max-h-48">
            {filtered.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => {
                  onChange(c.value);
                  setOpen(false);
                  setSearch('');
                }}
                className={clsx(
                  'w-full text-left px-4 py-2 text-sm hover:bg-[var(--clay-50)]',
                  c.value === value
                    ? 'text-[var(--clay-800)] font-medium bg-[var(--clay-50)]'
                    : 'text-[var(--clay-600)]'
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
