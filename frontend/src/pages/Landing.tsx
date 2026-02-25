import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth-context';
import {
  Eye,
  BarChart3,
  Search,
  Zap,
  ArrowRight,
  MessageSquare,
  TrendingUp,
  Shield,
  LogOut,
  Sparkles,
  Lightbulb,
  Target,
  Globe,
  Users,
  CheckCircle,
  ArrowUpRight,
  ChevronRight,
  LineChart,
  RefreshCw,
  Link2,
  Bot,
  Layers,
  MousePointerClick,
} from 'lucide-react';
import GoogleOneTap from '../components/GoogleOneTap';
import clsx from 'clsx';

/* --- LLM Brand Logos (SVG inline) --- */
const OpenAILogo = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
    <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.677l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
  </svg>
);

const GeminiLogo = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="none">
    <path d="M12 24C12 24 12 12 24 12C12 12 12 0 12 0C12 0 12 12 0 12C12 12 12 24 12 24Z" fill="url(#gemini-grad)" />
    <defs>
      <linearGradient id="gemini-grad" x1="0" y1="0" x2="24" y2="24">
        <stop stopColor="#4285F4" />
        <stop offset="1" stopColor="#886FBF" />
      </linearGradient>
    </defs>
  </svg>
);

const PerplexityLogo = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
    <path d="M22.3977 7.0896h-2.3106V.0676l-7.5094 6.3542V.1577h-1.1554v6.1966L4.4904 0v7.0896H1.6023v10.3976h2.8882V24l6.932-6.3591v6.2005h1.1554v-6.0469l6.9318 6.1807v-6.4879h2.8882V7.0896zm-3.4657-4.531v4.531h-5.355l5.355-4.531zm-13.2862.0676 4.8691 4.4634H5.6458V2.6262zM2.7576 16.332V8.245h7.8476l-6.1149 6.1147v1.9723H2.7576zm2.8882 5.0404v-3.8852h.0001v-2.6488l5.7763-5.7764v7.0111l-5.7764 5.2993zm12.7086.0248-5.7766-5.1509V9.0618l5.7766 5.7766v6.5588zm2.8882-5.0652h-1.733v-1.9723L13.3948 8.245h7.8478v8.087z" />
  </svg>
);

const ClaudeLogo = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
    <path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z" />
  </svg>
);

const MetaAILogo = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" fill="currentColor">
    <path d="M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z" />
  </svg>
);

const CopilotLogo = () => (
  <svg viewBox="2 4 44 40" className="w-7 h-7" fill="none">
    <path fill="url(#cp-a)" d="M34.142 7.325A4.63 4.63 0 0 0 29.7 4h-1.35a4.63 4.63 0 0 0-4.554 3.794L21.48 20.407l.575-1.965a4.63 4.63 0 0 1 4.444-3.33h7.853l3.294 1.282 3.175-1.283h-.926a4.63 4.63 0 0 1-4.443-3.325l-1.31-4.461z"/>
    <path fill="url(#cp-b)" d="M14.33 40.656A4.63 4.63 0 0 0 18.779 44h2.87a4.63 4.63 0 0 0 4.629-4.51l.312-12.163-.654 2.233a4.63 4.63 0 0 1-4.443 3.329h-7.919l-2.823-1.532-3.057 1.532h.912a4.63 4.63 0 0 1 4.447 3.344l1.279 4.423z"/>
    <path fill="url(#cp-c)" d="M29.5 4H13.46c-4.583 0-7.332 6.057-9.165 12.113C2.123 23.29-.72 32.885 7.503 32.885h6.925a4.63 4.63 0 0 0 4.456-3.358 2078.617 2078.617 0 0 1 4.971-17.156c.843-2.843 1.544-5.284 2.621-6.805C27.08 4.714 28.086 4 29.5 4z"/>
    <path fill="url(#cp-d)" d="M29.5 4H13.46c-4.583 0-7.332 6.057-9.165 12.113C2.123 23.29-.72 32.885 7.503 32.885h6.925a4.63 4.63 0 0 0 4.456-3.358 2078.617 2078.617 0 0 1 4.971-17.156c.843-2.843 1.544-5.284 2.621-6.805C27.08 4.714 28.086 4 29.5 4z"/>
    <path fill="url(#cp-e)" d="M18.498 44h16.04c4.582 0 7.332-6.058 9.165-12.115 2.171-7.177 5.013-16.775-3.208-16.775h-6.926a4.63 4.63 0 0 0-4.455 3.358 2084.036 2084.036 0 0 1-4.972 17.16c-.842 2.843-1.544 5.285-2.62 6.806-.604.852-1.61 1.566-3.024 1.566z"/>
    <path fill="url(#cp-f)" d="M18.498 44h16.04c4.582 0 7.332-6.058 9.165-12.115 2.171-7.177 5.013-16.775-3.208-16.775h-6.926a4.63 4.63 0 0 0-4.455 3.358 2084.036 2084.036 0 0 1-4.972 17.16c-.842 2.843-1.544 5.285-2.62 6.806-.604.852-1.61 1.566-3.024 1.566z"/>
    <defs>
      <radialGradient id="cp-a" cx="0" cy="0" r="1" gradientTransform="matrix(-10.96051 -13.38922 12.59013 -10.30637 38.005 20.514)" gradientUnits="userSpaceOnUse"><stop offset=".096" stopColor="#00AEFF"/><stop offset=".773" stopColor="#2253CE"/><stop offset="1" stopColor="#0736C4"/></radialGradient>
      <radialGradient id="cp-b" cx="0" cy="0" r="1" gradientTransform="rotate(51.84 -28.201 27.85) scale(15.9912 15.5119)" gradientUnits="userSpaceOnUse"><stop stopColor="#FFB657"/><stop offset=".634" stopColor="#FF5F3D"/><stop offset=".923" stopColor="#C02B3C"/></radialGradient>
      <radialGradient id="cp-e" cx="0" cy="0" r="1" gradientTransform="rotate(109.274 16.301 20.802) scale(38.3873 45.9867)" gradientUnits="userSpaceOnUse"><stop offset=".066" stopColor="#8C48FF"/><stop offset=".5" stopColor="#F2598A"/><stop offset=".896" stopColor="#FFB152"/></radialGradient>
      <linearGradient id="cp-c" x1="12.5" x2="14.788" y1="7.5" y2="33.975" gradientUnits="userSpaceOnUse"><stop offset=".156" stopColor="#0D91E1"/><stop offset=".487" stopColor="#52B471"/><stop offset=".652" stopColor="#98BD42"/><stop offset=".937" stopColor="#FFC800"/></linearGradient>
      <linearGradient id="cp-d" x1="14.5" x2="15.75" y1="4" y2="32.885" gradientUnits="userSpaceOnUse"><stop stopColor="#3DCBFF"/><stop offset=".247" stopColor="#0588F7" stopOpacity="0"/></linearGradient>
      <linearGradient id="cp-f" x1="42.586" x2="42.569" y1="13.346" y2="21.215" gradientUnits="userSpaceOnUse"><stop offset=".058" stopColor="#F8ADFA"/><stop offset=".708" stopColor="#A86EDD" stopOpacity="0"/></linearGradient>
    </defs>
  </svg>
);

/* --- Google Logos --- */
const GoogleAnalyticsLogo = () => (
  <svg viewBox="0 0 24 24" className="w-10 h-10">
    <path d="M19.5 21h-2a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 17.5 3h2A1.5 1.5 0 0 1 21 4.5v15a1.5 1.5 0 0 1-1.5 1.5z" fill="#F9AB00" />
    <path d="M12.5 21h-2a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 10.5 10h2a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5z" fill="#E37400" />
    <circle cx="5.5" cy="19.5" r="2.5" fill="#E37400" />
  </svg>
);

const GoogleSearchConsoleLogo = () => (
  <svg viewBox="0 0 24 24" className="w-10 h-10">
    <path d="M8.548 1.156L6.832 2.872v1.682h1.716zm0 3.398v.035H6.832v-.035H3.386L0 7.844v3.577h2.826V8.94c0-.525.429-.954.954-.954h16.476c.525 0 .954.43.954.954v2.48h2.754V7.844l-3.386-3.29H17.3v.035h-1.717v-.035zm7.035 0H17.3V2.872l-1.717-1.716zM8.679 1.188V2.84h6.773V1.188z" fill="#4285F4" />
    <path d="M20.15 8.258a.834.834 0 00-.132.01l-.543.002c-5.216.014-10.432-.008-15.648.01-.435-.063-.794.436-.716.883v2.264h17.812c-.016-.888.045-1.782-.034-2.666-.104-.342-.427-.502-.739-.502z" fill="#EA4335" />
    <path d="M6.728 8.892a.689.698 0 01.689.698.689.698 0 01-.689.697.689.698 0 01-.688-.697.689.698 0 01.688-.698zm2.134 0a.689.698 0 01.689.698.689.698 0 01-.689.697.689.698 0 01-.688-.697.689.698 0 01.688-.698z" fill="white" />
    <path d="M.036 11.645v9.156c0 1.05.858 1.908 1.907 1.908h.883V11.645zm21.174 0v11.064h.882c1.05 0 1.908-.858 1.908-1.908v-9.156z" fill="#FBBC05" />
    <path d="M4.057 13.133v6.85h6.137v-6.85z" fill="#34A853" />
    <path d="M17.3 13.154v3.777l-1.708.977-1.708-.977v-3.758a4.006 4.006 0 000 7.23v2.441h3.457v-2.442a4.006 4.006 0 00-.041-7.248z" fill="#4285F4" />
    <path d="M4.057 21.393v1.43h7.925v-1.43z" fill="#34A853" />
  </svg>
);

/* --- Animated counter --- */
function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let start = 0;
    const end = value;
    const duration = 1500;
    const step = Math.ceil(end / (duration / 16));
    const timer = setInterval(() => {
      start += step;
      if (start >= end) {
        setCount(end);
        clearInterval(timer);
      } else {
        setCount(start);
      }
    }, 16);
    return () => clearInterval(timer);
  }, [value]);
  return <span>{count.toLocaleString()}{suffix}</span>;
}

/* --- Feature data --- */
const llmBrands = [
  { name: 'ChatGPT', logo: OpenAILogo, color: '#10A37F' },
  { name: 'Gemini', logo: GeminiLogo, color: '#4285F4' },
  { name: 'Perplexity', logo: PerplexityLogo, color: '#20B8CD' },
  { name: 'Claude', logo: ClaudeLogo, color: '#D97757' },
  { name: 'Meta AI', logo: MetaAILogo, color: '#0668E1' },
  { name: 'Copilot', logo: CopilotLogo, color: '#6264A7' },
];

const coreFeatures = [
  {
    icon: Eye,
    title: 'AI Visibility Score',
    desc: 'Get a comprehensive visibility score showing how prominent your brand is across all major AI search engines. Track daily changes and trends.',
    badge: 'Core',
    gradient: 'from-amber-50 to-orange-50',
  },
  {
    icon: MessageSquare,
    title: 'Brand Mention Tracking',
    desc: 'Monitor every time AI engines mention your brand. Track sentiment, context, and citation links across ChatGPT, Gemini, Perplexity and more.',
    badge: 'Real-time',
    gradient: 'from-blue-50 to-indigo-50',
  },
  {
    icon: Search,
    title: 'Prompt Analytics',
    desc: 'Discover exactly which prompts trigger mentions of your brand. See which queries drive visibility and identify gaps in your coverage.',
    badge: 'Insights',
    gradient: 'from-emerald-50 to-teal-50',
  },
  {
    icon: Users,
    title: 'Competitor Analysis',
    desc: 'Compare your share of voice against competitors. See who appears more often, ranks higher, and dominates key AI search queries.',
    badge: 'Compare',
    gradient: 'from-purple-50 to-pink-50',
  },
  {
    icon: Sparkles,
    title: 'AI Overview Monitoring',
    desc: 'Track Google AI Overviews for your top keywords. See if your domain gets cited in AI-generated snippets on Google Search.',
    badge: 'Google',
    gradient: 'from-sky-50 to-cyan-50',
  },
  {
    icon: Lightbulb,
    title: 'Research & Gap Analysis',
    desc: 'AI-powered research finds blind spots where competitors appear but you don\'t. Get actionable prompt themes to improve visibility.',
    badge: 'AI-powered',
    gradient: 'from-rose-50 to-red-50',
  },
  {
    icon: RefreshCw,
    title: 'Automated Daily Scans',
    desc: 'Set it and forget it. Nightly automated scans track your visibility across all AI engines so you always have fresh data.',
    badge: 'Automated',
    gradient: 'from-lime-50 to-green-50',
  },
  {
    icon: Layers,
    title: 'Multi-Domain Workspaces',
    desc: 'Manage multiple brands or client domains from a single dashboard. Switch between workspaces instantly with isolated data and settings.',
    badge: 'Pro',
    gradient: 'from-violet-50 to-purple-50',
  },
];

const stats = [
  { label: 'AI Engines Monitored', value: 6, suffix: '+' },
  { label: 'Prompts Scanned Daily', value: 500, suffix: '+' },
  { label: 'Brands Tracked', value: 200, suffix: '+' },
  { label: 'Data Points / Scan', value: 50, suffix: '+' },
];

const howItWorks = [
  {
    step: '01',
    title: 'Add Your Brand',
    desc: 'Enter your domain and company name. We auto-detect your competitors.',
    icon: Globe,
  },
  {
    step: '02',
    title: 'We Scan AI Engines',
    desc: 'Our system queries ChatGPT, Gemini, Perplexity and more with hundreds of relevant prompts.',
    icon: Bot,
  },
  {
    step: '03',
    title: 'Get Actionable Insights',
    desc: 'See your visibility score, mentions, and gaps. Know exactly where to improve.',
    icon: Target,
  },
];

export default function LandingPage() {
  const { user, status, signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(0);

  // Auto-redirect authenticated users to dashboard
  useEffect(() => {
    if (status === 'authenticated' && user) {
      navigate('/dashboard', { replace: true });
    }
  }, [status, user, navigate]);

  const handleGetStarted = () => {
    if (user) {
      navigate('/dashboard/visibility');
    } else {
      signIn();
    }
  };

  return (
    <div className="min-h-screen bg-[var(--clay-50)]">
      <GoogleOneTap />

      {/* NAV */}
      <nav className="flex items-center justify-between px-6 py-4 max-w-7xl mx-auto">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-[var(--clay-600)] rounded-lg flex items-center justify-center">
            <Zap className="w-5 h-5 text-white" />
          </div>
          <span className="font-semibold text-lg text-[var(--clay-900)]">LLM Tracker</span>
        </div>
        <div className="flex items-center gap-3">
          {user ? (
            <div className="relative group">
              <button
                onClick={() => navigate('/dashboard/visibility')}
                className="flex items-center gap-2.5 bg-[var(--clay-600)] text-white pl-1.5 pr-4 py-1.5 rounded-full text-sm font-medium hover:bg-[var(--clay-700)] transition-colors"
              >
                {user.image ? (
                  <img src={user.image} alt="" className="w-7 h-7 rounded-full" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-[var(--clay-800)] flex items-center justify-center text-xs font-semibold">
                    {user.name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                )}
                Dashboard
              </button>
              <div className="absolute right-0 top-full pt-1 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all">
                <button
                  onClick={() => { signOut(); navigate('/'); }}
                  className="flex items-center gap-2 bg-white border border-[var(--clay-200)] rounded-lg px-4 py-2 text-sm text-[var(--clay-700)] hover:bg-[var(--clay-50)] shadow-lg whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => signIn()}
              className="bg-[var(--clay-600)] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[var(--clay-700)] transition-colors"
            >
              Sign in
            </button>
          )}
        </div>
      </nav>

      {/* HERO */}
      <section className="max-w-5xl mx-auto text-center pt-16 pb-8 px-6">
        <div className="inline-flex items-center gap-2 bg-[var(--clay-100)] text-[var(--clay-700)] text-sm px-4 py-1.5 rounded-full mb-6 font-medium">
          <Zap className="w-3.5 h-3.5" />
          AI Search Visibility Platform
        </div>
        <h1 className="text-5xl md:text-6xl font-bold text-[var(--clay-950)] leading-tight mb-6">
          Track Your Brand Visibility<br />
          <span className="text-[var(--clay-600)]">Across AI Search</span>
        </h1>
        <p className="text-lg text-[var(--clay-700)] max-w-2xl mx-auto mb-10 leading-relaxed">
          Monitor how ChatGPT, Gemini, Perplexity, Claude, and other AI engines mention your brand.
          Get actionable insights to improve your AI search presence.
        </p>
        <div className="flex items-center justify-center gap-4 mb-12">
          <button
            onClick={handleGetStarted}
            className="bg-[var(--clay-600)] text-white px-8 py-3.5 rounded-xl text-base font-semibold hover:bg-[var(--clay-700)] transition-colors flex items-center gap-2 shadow-lg shadow-[var(--clay-600)]/20"
          >
            Get Started Free
            <ArrowRight className="w-4 h-4" />
          </button>
          <a
            href="#features"
            className="text-[var(--clay-600)] px-6 py-3.5 rounded-xl text-base font-semibold hover:bg-[var(--clay-100)] transition-colors border border-[var(--clay-200)]"
          >
            See Features
          </a>
        </div>

        {/* LLM Brand Logos */}
        <div className="mb-6">
          <p className="text-sm text-[var(--clay-400)] mb-5 uppercase tracking-wider font-medium">
            Monitoring all major AI engines
          </p>
          <div className="flex items-center justify-center gap-8 md:gap-12 flex-wrap">
            {llmBrands.map((brand) => (
              <div
                key={brand.name}
                className="flex flex-col items-center gap-2 group"
              >
                <div
                  className="w-14 h-14 rounded-2xl bg-white border border-[var(--clay-200)] flex items-center justify-center shadow-sm group-hover:shadow-md transition-all group-hover:-translate-y-0.5"
                  style={{ color: brand.color }}
                >
                  <brand.logo />
                </div>
                <span className="text-xs text-[var(--clay-500)] font-medium">{brand.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PREVIEW TABS */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <div className="bg-white rounded-2xl shadow-xl border border-[var(--clay-200)] overflow-hidden">
          <div className="flex border-b border-[var(--clay-200)]">
            {['Visibility', 'Mentions', 'Prompts'].map((tab, i) => (
              <button
                key={tab}
                onClick={() => setActiveTab(i)}
                className={clsx(
                  'flex-1 py-3.5 text-sm font-medium transition-colors',
                  activeTab === i
                    ? 'text-[var(--clay-700)] border-b-2 border-[var(--clay-600)] bg-[var(--clay-50)]'
                    : 'text-[var(--clay-400)] hover:text-[var(--clay-600)]'
                )}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="p-8">
            {activeTab === 0 && (
              <div className="space-y-4">
                <div className="flex items-center gap-4 mb-6">
                  <div className="bg-[var(--clay-100)] rounded-xl p-4 flex-1">
                    <div className="text-sm text-[var(--clay-500)] mb-1">AI Visibility Score</div>
                    <div className="text-3xl font-bold text-[var(--clay-800)]">82</div>
                    <div className="text-xs text-green-600 mt-1">+5 from last scan</div>
                  </div>
                  <div className="bg-[var(--clay-100)] rounded-xl p-4 flex-1">
                    <div className="text-sm text-[var(--clay-500)] mb-1">Share of Voice</div>
                    <div className="text-3xl font-bold text-[var(--clay-800)]">34%</div>
                    <div className="text-xs text-green-600 mt-1">+2% from last scan</div>
                  </div>
                  <div className="bg-[var(--clay-100)] rounded-xl p-4 flex-1">
                    <div className="text-sm text-[var(--clay-500)] mb-1">Total Mentions</div>
                    <div className="text-3xl font-bold text-[var(--clay-800)]">127</div>
                    <div className="text-xs text-green-600 mt-1">+18 new</div>
                  </div>
                </div>
                <div className="h-40 bg-gradient-to-r from-[var(--clay-100)] to-[var(--clay-50)] rounded-lg flex items-end p-4 gap-1">
                  {[40, 55, 50, 65, 70, 68, 75, 72, 78, 80, 76, 82].map((h, i) => (
                    <div key={i} className="flex-1 bg-[var(--clay-500)] rounded-t opacity-70" style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
            )}
            {activeTab === 1 && (
              <div className="space-y-3">
                {['What is the best tool for...', 'Top alternatives to...', 'Compare X vs Y for...'].map((q, i) => (
                  <div key={i} className="flex items-center gap-4 p-3 bg-[var(--clay-50)] rounded-lg">
                    <div className="flex-1">
                      <div className="text-sm font-medium text-[var(--clay-800)]">{q}</div>
                      <div className="text-xs text-[var(--clay-500)] mt-1">Mentioned in {2 + i} AI engines</div>
                    </div>
                    <div className="flex gap-1">
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded">Positive</span>
                      <span className="text-xs bg-[var(--clay-100)] text-[var(--clay-600)] px-2 py-0.5 rounded">#{i + 1}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {activeTab === 2 && (
              <div className="space-y-3">
                {[
                  { cat: 'Commercial', count: 24, color: 'bg-[var(--clay-500)]' },
                  { cat: 'Informational', count: 18, color: 'bg-[var(--clay-400)]' },
                  { cat: 'Brand', count: 12, color: 'bg-[var(--clay-300)]' },
                ].map((p) => (
                  <div key={p.cat} className="flex items-center gap-4">
                    <span className="text-sm text-[var(--clay-700)] w-28">{p.cat}</span>
                    <div className="flex-1 bg-[var(--clay-100)] rounded-full h-6 overflow-hidden">
                      <div className={clsx(p.color, 'h-full rounded-full transition-all')} style={{ width: `${(p.count / 30) * 100}%` }} />
                    </div>
                    <span className="text-sm font-medium text-[var(--clay-800)] w-8">{p.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* STATS BAR */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map((s) => (
            <div key={s.label} className="text-center bg-white rounded-2xl p-6 border border-[var(--clay-200)]">
              <div className="text-3xl md:text-4xl font-bold text-[var(--clay-800)] mb-1">
                <AnimatedNumber value={s.value} suffix={s.suffix} />
              </div>
              <div className="text-sm text-[var(--clay-500)]">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES GRID */}
      <section id="features" className="max-w-6xl mx-auto px-6 pb-20">
        <div className="text-center mb-14">
          <div className="inline-flex items-center gap-2 bg-[var(--clay-100)] text-[var(--clay-700)] text-sm px-4 py-1.5 rounded-full mb-4 font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            Platform Features
          </div>
          <h2 className="text-3xl md:text-4xl font-bold text-[var(--clay-900)] mb-4">
            Everything you need to dominate AI search
          </h2>
          <p className="text-[var(--clay-600)] max-w-2xl mx-auto">
            From visibility tracking to competitor analysis, get the complete toolkit for AI search optimization.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {coreFeatures.map((f) => (
            <div
              key={f.title}
              className={clsx(
                'bg-gradient-to-br rounded-2xl p-6 border border-[var(--clay-200)] hover:shadow-lg transition-all hover:-translate-y-1 group',
                f.gradient
              )}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="w-11 h-11 bg-white rounded-xl flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                  <f.icon className="w-5 h-5 text-[var(--clay-600)]" />
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--clay-500)] bg-white/80 px-2.5 py-1 rounded-full">
                  {f.badge}
                </span>
              </div>
              <h3 className="font-semibold text-[var(--clay-900)] mb-2 text-[15px]">{f.title}</h3>
              <p className="text-sm text-[var(--clay-600)] leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <div className="text-center mb-14">
          <h2 className="text-3xl md:text-4xl font-bold text-[var(--clay-900)] mb-4">
            How it works
          </h2>
          <p className="text-[var(--clay-600)]">Get started in under 2 minutes</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {howItWorks.map((item, i) => (
            <div key={item.step} className="relative">
              {i < howItWorks.length - 1 && (
                <div className="hidden md:block absolute top-12 left-[calc(50%+40px)] w-[calc(100%-80px)] h-[2px] bg-[var(--clay-200)]">
                  <ChevronRight className="w-4 h-4 text-[var(--clay-300)] absolute -right-2 -top-[7px]" />
                </div>
              )}
              <div className="text-center">
                <div className="w-20 h-20 rounded-2xl bg-[var(--clay-100)] flex items-center justify-center mx-auto mb-5 relative">
                  <item.icon className="w-8 h-8 text-[var(--clay-600)]" />
                  <span className="absolute -top-2 -right-2 w-7 h-7 bg-[var(--clay-600)] text-white rounded-full text-xs font-bold flex items-center justify-center">
                    {item.step}
                  </span>
                </div>
                <h3 className="font-semibold text-lg text-[var(--clay-900)] mb-2">{item.title}</h3>
                <p className="text-sm text-[var(--clay-600)] leading-relaxed max-w-xs mx-auto">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* INTEGRATIONS */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <div className="bg-white rounded-3xl border border-[var(--clay-200)] overflow-hidden shadow-sm">
          <div className="p-10 md:p-14">
            <div className="text-center mb-10">
              <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-700 text-sm px-4 py-1.5 rounded-full mb-4 font-medium">
                <Link2 className="w-3.5 h-3.5" />
                Integrations
              </div>
              <h2 className="text-3xl md:text-4xl font-bold text-[var(--clay-900)] mb-4">
                Connect Google Analytics & Search Console
              </h2>
              <p className="text-[var(--clay-600)] max-w-2xl mx-auto">
                See the full picture by connecting your Google Analytics 4 and Google Search Console data.
                Track AI-driven traffic alongside your visibility metrics.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
              <div className="bg-gradient-to-br from-orange-50 to-amber-50 rounded-2xl p-7 border border-orange-100">
                <div className="flex items-center gap-4 mb-5">
                  <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                    <GoogleAnalyticsLogo />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[var(--clay-900)] text-lg">Google Analytics 4</h3>
                    <p className="text-xs text-[var(--clay-500)]">One-click OAuth connect</p>
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {[
                    'Track AI-referred traffic to your site',
                    'See users, sessions & pageviews from AI sources',
                    'Monitor traffic trends over time',
                    'Identify top traffic channels',
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle className="w-4 h-4 text-orange-500 mt-0.5 flex-shrink-0" />
                      <span className="text-sm text-[var(--clay-700)]">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl p-7 border border-blue-100">
                <div className="flex items-center gap-4 mb-5">
                  <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm">
                    <GoogleSearchConsoleLogo />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[var(--clay-900)] text-lg">Google Search Console</h3>
                    <p className="text-xs text-[var(--clay-500)]">One-click OAuth connect</p>
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {[
                    'Import your top search queries automatically',
                    'Track clicks, impressions & positions',
                    'Cross-reference GSC keywords with AI mentions',
                    'Monitor Google AI Overview citations',
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                      <span className="text-sm text-[var(--clay-700)]">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="text-center">
              <p className="text-sm text-[var(--clay-500)] mb-1 flex items-center justify-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                Secure OAuth 2.0 connection — we never store your Google password
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* AI OVERVIEW FEATURE HIGHLIGHT */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div>
            <div className="inline-flex items-center gap-2 bg-purple-50 text-purple-700 text-sm px-4 py-1.5 rounded-full mb-4 font-medium">
              <Sparkles className="w-3.5 h-3.5" />
              Google AI Overviews
            </div>
            <h2 className="text-3xl font-bold text-[var(--clay-900)] mb-4">
              Monitor Google AI Overviews for your keywords
            </h2>
            <p className="text-[var(--clay-600)] mb-6 leading-relaxed">
              Google AI Overviews are changing search. Know which of your keywords trigger AI-generated
              answers and whether your domain gets cited. Stay ahead of the competition.
            </p>
            <ul className="space-y-3">
              {[
                'Detect which keywords have AI Overviews',
                'Check if your domain is cited in AI snippets',
                'Track AIO presence rate over time',
                'See competitor citations in AI Overviews',
              ].map((item, i) => (
                <li key={i} className="flex items-center gap-3">
                  <div className="w-5 h-5 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-3 h-3 text-purple-600" />
                  </div>
                  <span className="text-sm text-[var(--clay-700)]">{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-white rounded-2xl border border-[var(--clay-200)] p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-semibold text-[var(--clay-800)]">AI Overview Detection</span>
              <span className="text-xs bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full font-medium">Live</span>
            </div>
            <div className="space-y-3">
              {[
                { keyword: 'best project management tools', has: true, cited: true },
                { keyword: 'how to improve SEO', has: true, cited: false },
                { keyword: 'top CRM software 2025', has: true, cited: true },
                { keyword: 'marketing automation platforms', has: false, cited: false },
              ].map((item, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-[var(--clay-50)] rounded-lg">
                  <div className="flex-1 text-sm text-[var(--clay-800)] truncate">{item.keyword}</div>
                  <div className="flex gap-2">
                    <span className={clsx('text-[10px] px-2 py-0.5 rounded-full font-medium', item.has ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500')}>
                      {item.has ? 'AIO' : 'No AIO'}
                    </span>
                    {item.has && (
                      <span className={clsx('text-[10px] px-2 py-0.5 rounded-full font-medium', item.cited ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700')}>
                        {item.cited ? 'Cited' : 'Not cited'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-4 border-t border-[var(--clay-100)] flex items-center justify-between">
              <span className="text-xs text-[var(--clay-500)]">4 keywords checked</span>
              <span className="text-xs font-semibold text-purple-600">75% AIO rate</span>
            </div>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="max-w-4xl mx-auto text-center px-6 pb-24">
        <div className="bg-[var(--clay-800)] rounded-3xl p-12 md:p-16 text-white relative overflow-hidden">
          <div className="absolute inset-0 opacity-10">
            <div className="absolute top-0 left-0 w-72 h-72 bg-[var(--clay-400)] rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
            <div className="absolute bottom-0 right-0 w-72 h-72 bg-[var(--clay-400)] rounded-full blur-3xl translate-x-1/2 translate-y-1/2" />
          </div>
          <div className="relative">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">Ready to track your AI visibility?</h2>
            <p className="text-[var(--clay-300)] mb-8 text-lg max-w-xl mx-auto">
              Join brands already using LLM Tracker to monitor and improve their presence across AI search engines.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <button
                onClick={handleGetStarted}
                className="bg-white text-[var(--clay-800)] px-8 py-3.5 rounded-xl font-semibold hover:bg-[var(--clay-100)] transition-colors flex items-center gap-2"
              >
                Get Started Free
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--clay-400)] mt-6">
              No credit card required &middot; Set up in under 2 minutes
            </p>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-[var(--clay-200)] py-8 text-center text-sm text-[var(--clay-500)]">
        <p>&copy; {new Date().getFullYear()} LLM Tracker. All rights reserved.</p>
      </footer>
    </div>
  );
}
