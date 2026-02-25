import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Search,
  BarChart3,
  Globe,
  Unlink,
} from 'lucide-react';
import clsx from 'clsx';
import { api } from '../../api';

interface IntegrationCard {
  type: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  color: string;
  bgColor: string;
  connected: boolean;
  docsUrl?: string;
}

export default function IntegrationsPage() {
  const [loading, setLoading] = useState(true);
  const [gscConnected, setGscConnected] = useState(false);
  const [ga4Connected, setGa4Connected] = useState(false);
  const [bingConnected, setBingConnected] = useState(false);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    try {
      const res = await api.fetch('/api/integrations/status');
      const data = await res.json();
      setGscConnected(data.gsc || false);
      setGa4Connected(data.ga4 || false);
      setBingConnected(data.bing || false);
    } catch {}
    finally { setLoading(false); }
  };

  const handleConnect = async (type: string) => {
    setConnecting(type);
    try {
      const res = await api.fetch(`/api/integrations/connect?type=${type}`);
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      setConnecting(null);
    }
  };

  const handleDisconnect = async (type: string) => {
    if (!confirm(`Are you sure you want to disconnect this integration? You can reconnect it later.`)) return;

    setDisconnecting(type);
    try {
      const res = await api.fetch('/api/integrations/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type }),
      });
      if (res.ok) {
        if (type === 'gsc') setGscConnected(false);
        if (type === 'ga4') setGa4Connected(false);
        if (type === 'bing') setBingConnected(false);
      }
    } catch {}
    finally { setDisconnecting(null); }
  };

  const integrations: IntegrationCard[] = [
    {
      type: 'gsc',
      name: 'Google Search Console',
      description: 'See search queries, clicks, impressions, and average position from Google Search.',
      icon: (
        <svg viewBox="0 0 24 24" className="w-7 h-7">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
        </svg>
      ),
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
      connected: gscConnected,
      docsUrl: 'https://search.google.com/search-console',
    },
    {
      type: 'ga4',
      name: 'Google Analytics 4',
      description: 'Track site traffic, user sessions, and AI referral sources like ChatGPT and Perplexity.',
      icon: (
        <div className="w-7 h-7 bg-orange-100 rounded-lg flex items-center justify-center">
          <BarChart3 className="w-4 h-4 text-orange-600" />
        </div>
      ),
      color: 'text-orange-600',
      bgColor: 'bg-orange-50',
      connected: ga4Connected,
      docsUrl: 'https://analytics.google.com',
    },
    {
      type: 'bing',
      name: 'Bing Webmaster Tools',
      description: 'See Bing search performance, keywords, and prepare for Copilot AI citation data when available.',
      icon: (
        <svg viewBox="0 0 24 24" className="w-7 h-7">
          <path d="M4 2v18.54l5.5 2.96 7-4.08L20 17.5V8l-7.5 3.5L10 10V4.5L4 2z" fill="#008373"/>
          <path d="M10 10v5.07l6.5 3.43 3.5-1.93v-8.5L10 10z" fill="#00A98E" opacity="0.8"/>
        </svg>
      ),
      color: 'text-teal-600',
      bgColor: 'bg-teal-50',
      connected: bingConnected,
      docsUrl: 'https://www.bing.com/webmasters',
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-52 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const connectedCount = integrations.filter((i) => i.connected).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-semibold text-[var(--clay-900)]">Integrations</h2>
        <p className="text-sm text-[var(--clay-500)] mt-1">
          Connect your accounts to enrich your AI visibility data with real traffic and search insights.
        </p>
      </div>

      {/* Summary */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2 text-sm text-[var(--clay-600)]">
          <Link2 className="w-4 h-4" />
          <span><strong>{connectedCount}</strong> of {integrations.length} connected</span>
        </div>
      </div>

      {/* Integration Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {integrations.map((integration) => (
          <div
            key={integration.type}
            className={clsx(
              'bg-white rounded-xl border overflow-hidden transition-shadow hover:shadow-md',
              integration.connected ? 'border-green-200' : 'border-[var(--clay-200)]'
            )}
          >
            {/* Status bar */}
            {integration.connected && (
              <div className="bg-green-50 px-5 py-2 flex items-center justify-between border-b border-green-100">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                  <span className="text-xs font-medium text-green-700">Connected</span>
                </div>
                <button
                  onClick={() => handleDisconnect(integration.type)}
                  disabled={disconnecting === integration.type}
                  className="text-xs text-[var(--clay-400)] hover:text-red-600 flex items-center gap-1 transition-colors"
                >
                  {disconnecting === integration.type ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Unlink className="w-3 h-3" />
                  )}
                  Disconnect
                </button>
              </div>
            )}

            <div className="p-5">
              {/* Icon + Name */}
              <div className="flex items-center gap-3 mb-3">
                {integration.icon}
                <div>
                  <h3 className="text-sm font-semibold text-[var(--clay-900)]">{integration.name}</h3>
                </div>
              </div>

              {/* Description */}
              <p className="text-xs text-[var(--clay-500)] leading-relaxed mb-5">
                {integration.description}
              </p>

              {/* Actions */}
              <div className="flex items-center gap-2">
                {integration.connected ? (
                  <div className="flex items-center gap-2 w-full">
                    <span className="flex-1 text-xs text-green-600 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Active
                    </span>
                    {integration.docsUrl && (
                      <a
                        href={integration.docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[var(--clay-400)] hover:text-[var(--clay-600)] flex items-center gap-1"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <button
                    onClick={() => handleConnect(integration.type)}
                    disabled={connecting === integration.type}
                    className={clsx(
                      'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors',
                      'bg-[var(--clay-600)] text-white hover:bg-[var(--clay-700)] disabled:opacity-50'
                    )}
                  >
                    {connecting === integration.type ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Connecting...
                      </>
                    ) : (
                      <>
                        <Link2 className="w-4 h-4" />
                        Connect {integration.name.split(' ')[0]}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Coming Soon */}
      <div className="bg-[var(--clay-50)] rounded-xl p-6 border border-dashed border-[var(--clay-200)]">
        <div className="flex items-center gap-3 mb-2">
          <Globe className="w-5 h-5 text-[var(--clay-400)]" />
          <h3 className="text-sm font-semibold text-[var(--clay-700)]">More integrations coming soon</h3>
        </div>
      </div>
    </div>
  );
}
