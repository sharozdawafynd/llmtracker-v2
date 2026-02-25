import { Router, Response } from 'express';
import crypto from 'crypto';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';
import { config } from '../config';
import { getActiveWorkspace } from '../services/workspace.service';
import { getValidAccessToken } from '../services/google-api.service';

const router = Router();

// ── Constants ──────────────────────────────────────────────────────────

const GOOGLE_SCOPES: Record<string, string> = {
  gsc: 'https://www.googleapis.com/auth/webmasters.readonly',
  ga4: 'https://www.googleapis.com/auth/analytics.readonly',
};

const BING_API_BASE = 'https://ssl.bing.com/webmaster/api.svc/json';

// Comprehensive AI source definitions
const AI_SOURCES = [
  { name: 'ChatGPT', keys: ['chatgpt', 'openai'], color: '#74AA9C' },
  { name: 'Perplexity AI', keys: ['perplexity'], color: '#20808D' },
  { name: 'Microsoft Copilot', keys: ['copilot'], color: '#7B83EB' },
  { name: 'Gemini', keys: ['gemini'], color: '#8E75B2' },
  { name: 'Claude', keys: ['claude'], color: '#D4A574' },
  { name: 'Grok', keys: ['grok'], color: '#1DA1F2' },
  { name: 'DeepSeek', keys: ['deepseek'], color: '#4D6BFE' },
  { name: 'Meta AI', keys: ['meta.ai'], color: '#0668E1' },
  { name: 'You.com', keys: ['you.com'], color: '#6C5CE7' },
  { name: 'Phind', keys: ['phind'], color: '#22C55E' },
  { name: 'Poe', keys: ['poe.com'], color: '#5F48C2' },
  { name: 'Kagi', keys: ['kagi'], color: '#FFB319' },
  { name: 'HuggingChat', keys: ['huggingface', 'huggingchat'], color: '#FFD21E' },
  { name: 'Jasper', keys: ['jasper.ai'], color: '#E11D48' },
  { name: 'Writesonic', keys: ['writesonic'], color: '#6366F1' },
  { name: 'Copy.ai', keys: ['copy.ai', 'copyai'], color: '#8B5CF6' },
];

// ── Types ──────────────────────────────────────────────────────────────

interface GSCRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface ScoredQuery {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  score: number;
  category: string;
  signals: string[];
}

// ── HMAC State Helpers ────────────────────────────────────────────────

function signState(payload: string): string {
  return crypto.createHmac('sha256', config.jwtSecret).update(payload).digest('hex');
}

function verifyState(payload: string, sig: string): boolean {
  const expected = crypto.createHmac('sha256', config.jwtSecret).update(payload).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// ── AI Source Matcher ─────────────────────────────────────────────────

function matchAISource(sessionSource: string): string | null {
  const lower = sessionSource.toLowerCase();
  for (const ai of AI_SOURCES) {
    for (const key of ai.keys) {
      if (lower.includes(key)) return ai.name;
    }
  }
  return null;
}

// ── Bing Helpers ──────────────────────────────────────────────────────

async function getValidBingToken(integrationId: string): Promise<string | null> {
  const integration = await prisma.integration.findUnique({
    where: { id: integrationId },
  });

  if (!integration || !integration.accessToken) return null;

  // Check if token is expired (with 5 min buffer)
  if (integration.expiresAt && new Date(integration.expiresAt) < new Date(Date.now() + 5 * 60 * 1000)) {
    if (!integration.refreshToken) {
      console.error(`[bing] No refresh token for integration ${integrationId}`);
      return null;
    }

    const res = await fetch('https://www.bing.com/webmasters/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.bingClientId,
        client_secret: config.bingClientSecret,
        refresh_token: integration.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[bing] Token refresh failed:', res.status, errText);
      return null;
    }

    const tokens = await res.json();
    await prisma.integration.update({
      where: { id: integrationId },
      data: {
        accessToken: tokens.access_token,
        expiresAt: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000)
          : null,
      },
    });

    console.log('[bing] Token refreshed');
    return tokens.access_token;
  }

  return integration.accessToken;
}

// Parse Bing's OData date format: "/Date(1754982000000-0700)/" -> Date object
function parseBingDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const match = dateStr.match(/\/Date\((\d+)([+-]\d{4})?\)\//);
  if (match) {
    return new Date(parseInt(match[1]));
  }
  // Fallback: try regular date parsing
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

// Bing API often wraps results in { d: [...] } or { d: { results: [...] } }
function unwrapBingResponse(data: any): any {
  if (data && typeof data === 'object' && 'd' in data) {
    const d = data.d;
    if (Array.isArray(d)) return d;
    if (d && typeof d === 'object' && Array.isArray(d.results)) return d.results;
    if (d && typeof d === 'object' && Array.isArray(d.Results)) return d.Results;
    return d;
  }
  if (Array.isArray(data)) return data;
  return data;
}

async function bingApiCall(method: string, siteUrl: string, accessToken: string) {
  const url = `${BING_API_BASE}/${method}?siteUrl=${encodeURIComponent(siteUrl)}`;
  console.log(`[bing] Calling ${method} for ${siteUrl}`);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`[bing] ${method} failed:`, res.status, errText);
    return null;
  }
  const raw = await res.json();
  console.log(
    `[bing] ${method} response type:`,
    typeof raw,
    Array.isArray(raw) ? 'array' : raw?.d ? 'has d property' : 'plain object'
  );
  return unwrapBingResponse(raw);
}

// ── GSC Suggest-Prompts Helpers ───────────────────────────────────────

const NAV_PATTERN =
  /\b(login|signin|sign in|sign up|signup|download|app|portal|dashboard|account|password|reset|pricing|contact|support|help center)\b/;

function buildBrandTerms(domain: string, name: string): string[] {
  const d = domain.toLowerCase().replace(/^www\./, '');
  const parts = d.split('.');
  const terms: string[] = [];
  if (parts[0] && parts[0].length > 2) terms.push(parts[0]);
  const nameLower = name.toLowerCase();
  if (nameLower.length > 2 && !terms.includes(nameLower)) terms.push(nameLower);
  return terms;
}

function buildCompetitorTerms(competitors: { domain: string; name: string | null }[]): string[] {
  return competitors
    .flatMap((c) => {
      const d = c.domain.toLowerCase().replace(/^www\./, '').split('.')[0];
      const terms = d && d.length > 2 ? [d] : [];
      if (c.name && c.name.length > 2) terms.push(c.name.toLowerCase());
      return terms;
    })
    .filter((t, i, arr) => arr.indexOf(t) === i);
}

function filterQueries(rows: GSCRow[], brandTerms: string[]): GSCRow[] {
  return rows.filter((r) => {
    const q = r.keys[0].toLowerCase();
    if (q.split(/\s+/).length < 2) return false;
    if (r.impressions < 5) return false; // Lowered from 10 to 5 to catch more long-tail
    if (brandTerms.some((t) => q.includes(t))) return false;
    if (NAV_PATTERN.test(q)) return false;
    if (/^https?:\/\//.test(q) || /\.(com|org|net|io|co)\s*$/.test(q)) return false;
    if (q.length > 100 || q.length < 5) return false;
    return true;
  });
}

// ── Fuzzy dedup ───────────────────────────────────────────────────────

function querySignature(q: string): string {
  const stopwords = new Set([
    'a', 'an', 'the', 'of', 'for', 'in', 'on', 'to', 'from', 'with',
    'without', 'and', 'or', 'is', 'are', 'my', 'your', 'i', 'you',
    'do', 'does', 'can', 'how', 'what', 'which', 'it', 'its',
  ]);
  const words = q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => !stopwords.has(w) && w.length > 1);
  return words.sort().join(' ');
}

function deduplicateQueries(scored: ScoredQuery[]): ScoredQuery[] {
  const seen = new Map<string, ScoredQuery>();
  for (const s of scored) {
    const sig = querySignature(s.query);
    const existing = seen.get(sig);
    if (!existing || s.score > existing.score || (s.score === existing.score && s.impressions > existing.impressions)) {
      seen.set(sig, s);
    }
  }
  return [...seen.values()];
}

// ── 3 categories: question, best-of, competitor ──────────────────────

function categorizeQuery(q: string, competitorTerms: string[]): string {
  // Best-of
  if (/\b(best|top\s?\d*|recommended|review|reviews|ranking|rated|trusted|reliable|popular)\b/.test(q)) return 'best-of';
  if (/\b(vs|versus|compared to|comparison|difference between|or\b.*\bwhich)\b/.test(q)) return 'best-of';
  if (/\b(alternative|alternatives|similar to|instead of|replacement|switch from)\b/.test(q)) return 'best-of';
  if (/\b(pros and cons|advantages|disadvantages|benefits)\b/.test(q)) return 'best-of';
  if (/\b(free|online|tool|tools|software|platform|service|website|site)\b.*\b(for|to)\b/.test(q)) return 'best-of';
  if (/\b(for|to)\b.*\b(free|online)\b/.test(q)) return 'best-of';

  // Competitor mentions
  if (competitorTerms.some((t) => q.includes(t))) return 'competitor';

  // Question
  if (/^(how to|how do|how can|how does|how much|how many|how long|how often)\b/.test(q)) return 'question';
  if (/^(what is|what are|what does|what do|what kind|what type|what tools|what software|what platform)\b/.test(q)) return 'question';
  if (/^(which|which is|which are)\b/.test(q)) return 'question';
  if (/^(why|why do|why does|why is|why are|why should)\b/.test(q)) return 'question';
  if (/^(should i|should you|should we|can i|can you|can we|is it|is there|are there|do i need|does it)\b/.test(q)) return 'question';
  if (/^(where to|where can|when to|when should|when is)\b/.test(q)) return 'question';
  if (/\?$/.test(q)) return 'question';
  if (/\b(guide|tutorial|example|examples|explained|tips|checklist|step by step|walkthrough)\b/.test(q)) return 'question';

  return 'general';
}

// ── Question sub-type for diversity ──────────────────────────────────

function questionSubType(q: string): string {
  if (/^(how to|how do|how can|how does)\b/.test(q)) return 'how-to';
  if (/^(how much|how many|how long|how often)\b/.test(q)) return 'how-quantitative';
  if (/^(what is|what are|what does|what do|what kind|what type|what tools|what software|what platform)\b/.test(q)) return 'what';
  if (/^(which|which is|which are)\b/.test(q)) return 'which';
  if (/^(why|why do|why does|why is|why are|why should)\b/.test(q)) return 'why';
  if (/^(should i|should you|should we|can i|can you|can we|do i need|does it)\b/.test(q)) return 'decision';
  if (/^(is it|is there|are there)\b/.test(q)) return 'decision';
  if (/^(where to|where can|when to|when should|when is)\b/.test(q)) return 'where-when';
  if (/\b(guide|tutorial|example|examples|explained|tips|checklist|walkthrough|step by step)\b/.test(q)) return 'educational';
  if (/\?$/.test(q)) return 'other-question';
  return 'other-question';
}

// ── Scoring ───────────────────────────────────────────────────────────

function scoreQuery(
  r: GSCRow,
  imp90th: number,
  competitorTerms: string[]
): ScoredQuery {
  const q = r.keys[0].toLowerCase();
  let score = 0;
  const signals: string[] = [];

  // Signal 1: Question/intent format
  const patterns: [RegExp, number, string][] = [
    [/^(how to|how do|how can|how does)\b/, 25, 'How-to query'],
    [/^(how much|how many|how long|how often)\b/, 25, 'Quantitative query'],
    [/^(what is|what are|what does|what do|what tools|what software|what platform|what kind|what type)\b/, 25, 'What-is query'],
    [/^(which|which is|which are)\b/, 25, 'Which query'],
    [/^(why|why do|why does|why is|why should)\b/, 25, 'Why query'],
    [/^(should i|should you|can i|can you|is it|is there|are there|do i need|does it)\b/, 25, 'Decision query'],
    [/^(where to|where can|when to|when should)\b/, 25, 'Where/when query'],
    [/\b(vs|versus|compared to|comparison|difference between)\b/, 25, 'Comparison query'],
    [/\b(alternative|alternatives|similar to|instead of|replacement)\b/, 25, 'Alternative query'],
    [/\b(best|top\s?\d*|recommended|review|reviews|ranking|trusted|reliable)\b/, 25, 'Best/review query'],
    [/\b(guide|tutorial|example|examples|explained|tips|checklist|walkthrough|step by step)\b/, 25, 'Educational query'],
    [/\b(free|online|tool|tools|software|platform)\b/, 20, 'Tool/software query'],
    [/\?$/, 20, 'Question format'],
  ];
  for (const [pat, pts, label] of patterns) {
    if (pat.test(q)) {
      score += pts;
      signals.push(label);
      break;
    }
  }

  // Signal 2: High impressions (0-15)
  if (r.impressions >= imp90th) {
    score += 15;
    signals.push('Top 10% impressions');
  } else if (r.impressions >= imp90th * 0.5) {
    score += 8;
    signals.push('High impressions');
  }

  // Signal 3: Good Google position (0-15)
  if (r.position <= 3) {
    score += 15;
    signals.push('Top 3 position');
  } else if (r.position <= 10) {
    score += 10;
    signals.push('Page 1 position');
  } else if (r.position <= 20) {
    score += 5;
    signals.push('Page 2 position');
  }

  // Signal 4: Low CTR + good position = AI displacement (0-25)
  if (r.position <= 10 && r.ctr < 0.02 && r.impressions >= 50) {
    score += 25;
    signals.push('Possible AI displacement');
  } else if (r.position <= 10 && r.ctr < 0.05 && r.impressions >= 30) {
    score += 15;
    signals.push('Below-average CTR');
  }

  // Signal 5: Mentions competitor (0-20)
  if (competitorTerms.some((t) => q.includes(t))) {
    score += 20;
    signals.push('Mentions competitor');
  }

  // Signal 6: Good query length 3-8 words (0-5)
  const wc = q.split(/\s+/).length;
  if (wc >= 3 && wc <= 8) {
    score += 5;
    signals.push('Good length');
  }

  return {
    query: r.keys[0],
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: Math.round(r.ctr * 10000) / 100,
    position: Math.round(r.position * 10) / 10,
    score,
    category: categorizeQuery(q, competitorTerms),
    signals,
  };
}

// ── Balanced selection ────────────────────────────────────────────────

function balanceSelection(scored: ScoredQuery[], target: number): ScoredQuery[] {
  scored.sort((a, b) => b.score - a.score);

  // Filter out "general"
  scored = scored.filter((s) => s.category !== 'general');

  // Deduplicate
  scored = deduplicateQueries(scored);
  scored.sort((a, b) => b.score - a.score);

  const selected: ScoredQuery[] = [];
  const used = new Set<string>();

  // 1. Fill Competitor (up to 10)
  const competitors = scored.filter((s) => s.category === 'competitor');
  for (const s of competitors.slice(0, 10)) {
    selected.push(s);
    used.add(s.query.toLowerCase());
  }

  // 2. Fill Best-of (up to 10)
  const bestOf = scored.filter((s) => s.category === 'best-of' && !used.has(s.query.toLowerCase()));
  for (const s of bestOf.slice(0, 10)) {
    selected.push(s);
    used.add(s.query.toLowerCase());
  }

  // 3. Fill Question with sub-type diversity
  const questionSlots = target - selected.length;
  const questions = scored.filter((s) => s.category === 'question' && !used.has(s.query.toLowerCase()));

  // Group by sub-type
  const subTypeGroups = new Map<string, ScoredQuery[]>();
  for (const q of questions) {
    const st = questionSubType(q.query.toLowerCase());
    if (!subTypeGroups.has(st)) subTypeGroups.set(st, []);
    subTypeGroups.get(st)!.push(q);
  }

  let questionCount = 0;
  const subTypes = [...subTypeGroups.keys()];
  const subTypeIdx = new Map<string, number>();
  subTypes.forEach((st) => subTypeIdx.set(st, 0));

  // First pass: take 2 from each sub-type for diversity
  for (const st of subTypes) {
    if (questionCount >= questionSlots) break;
    const group = subTypeGroups.get(st)!;
    const take = Math.min(2, group.length);
    for (let i = 0; i < take && questionCount < questionSlots; i++) {
      if (!used.has(group[i].query.toLowerCase())) {
        selected.push(group[i]);
        used.add(group[i].query.toLowerCase());
        questionCount++;
      }
    }
    subTypeIdx.set(st, take);
  }

  // Second pass: round-robin until full
  let keepGoing = true;
  while (keepGoing && questionCount < questionSlots) {
    keepGoing = false;
    for (const st of subTypes) {
      if (questionCount >= questionSlots) break;
      const group = subTypeGroups.get(st)!;
      const idx = subTypeIdx.get(st)!;
      if (idx < group.length) {
        const candidate = group[idx];
        if (!used.has(candidate.query.toLowerCase())) {
          selected.push(candidate);
          used.add(candidate.query.toLowerCase());
          questionCount++;
          keepGoing = true;
        }
        subTypeIdx.set(st, idx + 1);
      }
    }
  }

  selected.sort((a, b) => b.score - a.score);
  return selected;
}

// =====================================================================
// ROUTES
// =====================================================================

// ── 1. GET /api/integrations/status ─────────────────────────────────

router.get('/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);

    if (!workspace) {
      res.json({ gsc: false, ga4: false, bing: false });
      return;
    }

    const gsc = workspace.integrations.some((i) => i.type === 'gsc' && i.accessToken);
    const ga4 = workspace.integrations.some((i) => i.type === 'ga4' && i.accessToken);
    const bing = workspace.integrations.some((i) => i.type === 'bing' && i.accessToken);

    res.json({ gsc, ga4, bing });
  } catch (error: any) {
    console.error('[integrations/status]', error.message);
    res.status(500).json({ error: 'Failed to fetch integration status' });
  }
});

// ── 2. GET /api/integrations/connect?type=gsc|ga4|bing ─────────────

router.get('/connect', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const type = req.query.type as string | undefined;
    if (!type || !['gsc', 'ga4', 'bing'].includes(type)) {
      res.status(400).json({ error: 'Invalid integration type' });
      return;
    }

    // Build callback redirect URI from backend URL
    const protocol = req.protocol;
    const host = req.get('host');
    const backendUrl = `${protocol}://${host}`;
    const redirectUri = `${backendUrl}/api/integrations/callback`;

    const statePayload = JSON.stringify({ type, userId: req.userId });
    const signature = signState(statePayload);
    const encodedState = Buffer.from(JSON.stringify({ payload: statePayload, sig: signature })).toString('base64');

    // Bing Webmaster Tools OAuth
    if (type === 'bing') {
      const params = new URLSearchParams({
        client_id: config.bingClientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'webmaster.read',
        state: encodedState,
      });

      res.json({ url: `https://www.bing.com/webmasters/oauth/authorize?${params.toString()}` });
      return;
    }

    // Google OAuth (GSC / GA4)
    const params = new URLSearchParams({
      client_id: config.googleClientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPES[type],
      access_type: 'offline',
      prompt: 'consent',
      state: encodedState,
    });

    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
  } catch (error: any) {
    console.error('[integrations/connect]', error.message);
    res.status(500).json({ error: 'Failed to initiate OAuth flow' });
  }
});

// ── 3. GET /api/integrations/callback ───────────────────────────────

router.get('/callback', async (req: AuthRequest, res: Response) => {
  const code = req.query.code as string | undefined;
  const stateParam = req.query.state as string | undefined;

  if (!code || !stateParam) {
    res.redirect(`${config.frontendUrl}/dashboard/traffic?error=missing_params`);
    return;
  }

  let state: { type: string; userId: string };
  try {
    const decoded = JSON.parse(Buffer.from(stateParam, 'base64').toString());

    // Verify HMAC signature to prevent state tampering
    if (!decoded.payload || !decoded.sig || !verifyState(decoded.payload, decoded.sig)) {
      res.redirect(`${config.frontendUrl}/dashboard/traffic?error=invalid_state`);
      return;
    }

    state = JSON.parse(decoded.payload);
  } catch {
    res.redirect(`${config.frontendUrl}/dashboard/traffic?error=invalid_state`);
    return;
  }

  // Validate state.type
  if (!['gsc', 'ga4', 'bing'].includes(state.type)) {
    res.redirect(`${config.frontendUrl}/dashboard/traffic?error=invalid_state`);
    return;
  }

  // Build callback redirect URI from request
  const protocol = req.protocol;
  const host = req.get('host');
  const backendUrl = `${protocol}://${host}`;
  const redirectUri = `${backendUrl}/api/integrations/callback`;

  // Determine token endpoint and credentials based on type
  let tokenUrl: string;
  let tokenBody: URLSearchParams;

  if (state.type === 'bing') {
    tokenUrl = 'https://www.bing.com/webmasters/oauth/token';
    tokenBody = new URLSearchParams({
      code,
      client_id: config.bingClientId,
      client_secret: config.bingClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
  } else {
    tokenUrl = 'https://oauth2.googleapis.com/token';
    tokenBody = new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
  }

  // Exchange code for tokens
  const tokenRes = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody,
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    console.error(`[${state.type}] Token exchange failed:`, err);
    res.redirect(`${config.frontendUrl}/dashboard/traffic?error=token_exchange`);
    return;
  }

  const tokens = await tokenRes.json();

  // Find the user's active workspace
  const workspace = await getActiveWorkspace(state.userId);

  if (!workspace) {
    res.redirect(`${config.frontendUrl}/dashboard/traffic?error=no_workspace`);
    return;
  }

  // Upsert the integration
  const existing = await prisma.integration.findFirst({
    where: { workspaceId: workspace.id, type: state.type },
  });

  if (existing) {
    await prisma.integration.update({
      where: { id: existing.id },
      data: {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || existing.refreshToken,
        expiresAt: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000)
          : null,
      },
    });
  } else {
    await prisma.integration.create({
      data: {
        workspaceId: workspace.id,
        type: state.type,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000)
          : null,
      },
    });
  }

  // Redirect to frontend on success
  const redirectPage = state.type === 'bing' ? 'integrations' : 'traffic';
  res.redirect(`${config.frontendUrl}/dashboard/${redirectPage}?connected=${state.type}`);
});

// ── 4. POST /api/integrations/disconnect ────────────────────────────

router.post('/disconnect', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { type } = req.body;
    if (!type || !['gsc', 'ga4', 'bing'].includes(type)) {
      res.status(400).json({ error: 'Invalid integration type' });
      return;
    }

    const workspace = await getActiveWorkspace(req.userId!);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = await prisma.integration.findFirst({
      where: { workspaceId: workspace.id, type },
    });

    if (!integration) {
      res.status(404).json({ error: 'Integration not found' });
      return;
    }

    await prisma.integration.delete({ where: { id: integration.id } });

    res.json({ success: true, type });
  } catch (error: any) {
    console.error('[integrations/disconnect]', error.message);
    res.status(500).json({ error: 'Failed to disconnect integration' });
  }
});

// ── 5. GET /api/integrations/gsc/sites ──────────────────────────────

router.get('/gsc/sites', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);

    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i) => i.type === 'gsc');
    if (!integration) {
      res.status(400).json({ error: 'GSC not connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Token expired' });
      return;
    }

    const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!sitesRes.ok) {
      res.status(500).json({ error: 'Failed to fetch sites' });
      return;
    }

    const sitesData = await sitesRes.json();
    const sites = (sitesData.siteEntry || []).map((s: any) => ({
      siteUrl: s.siteUrl,
      permissionLevel: s.permissionLevel,
    }));

    res.json({ sites, currentSiteUrl: integration.siteUrl });
  } catch (error: any) {
    console.error('[integrations/gsc/sites]', error.message);
    res.status(500).json({ error: 'Failed to fetch GSC sites' });
  }
});

// ── 6. POST /api/integrations/gsc/select-site ──────────────────────

router.post('/gsc/select-site', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { siteUrl } = req.body;
    if (!siteUrl) {
      res.status(400).json({ error: 'siteUrl required' });
      return;
    }

    const workspace = await getActiveWorkspace(req.userId!);

    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i) => i.type === 'gsc');
    if (!integration) {
      res.status(400).json({ error: 'GSC not connected' });
      return;
    }

    await prisma.integration.update({
      where: { id: integration.id },
      data: { siteUrl },
    });

    res.json({ ok: true, siteUrl });
  } catch (error: any) {
    console.error('[integrations/gsc/select-site]', error.message);
    res.status(500).json({ error: 'Failed to select GSC site' });
  }
});

// ── 7. GET /api/integrations/gsc/data ───────────────────────────────

router.get('/gsc/data', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);

    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i) => i.type === 'gsc');
    if (!integration) {
      res.status(400).json({ error: 'GSC not connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Token expired. Please reconnect GSC.' });
      return;
    }

    // Get date range from query params (supports custom startDate/endDate)
    const customStart = req.query.startDate as string | undefined;
    const customEnd = req.query.endDate as string | undefined;
    const days = parseInt((req.query.days as string) || '28');
    const validDays = [7, 14, 28, 90].includes(days) ? days : 28;

    // Detect site URL matching workspace domain
    let siteUrl: string | null = integration.siteUrl ?? null;
    if (!siteUrl) {
      const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!sitesRes.ok) {
        const err = await sitesRes.text();
        console.error('[GSC] Failed to fetch sites:', err);
        res.status(500).json({ error: 'Failed to fetch sites from GSC' });
        return;
      }

      const sitesData = await sitesRes.json();
      const sites = sitesData.siteEntry || [];

      const domain = workspace.domain.toLowerCase().replace(/^www\./, '');

      // Priority 1: sc-domain exact match (most comprehensive)
      let match = sites.find((s: any) => s.siteUrl.toLowerCase() === `sc-domain:${domain}`);

      // Priority 2: Exact https://domain/ or https://www.domain/
      if (!match) {
        match = sites.find((s: any) => {
          const url = s.siteUrl.toLowerCase();
          return (
            url === `https://${domain}/` ||
            url === `https://www.${domain}/` ||
            url === `http://${domain}/` ||
            url === `http://www.${domain}/`
          );
        });
      }

      // Do NOT fallback to subdomains
      if (match) {
        siteUrl = match.siteUrl;
        await prisma.integration.update({
          where: { id: integration.id },
          data: { siteUrl },
        });
      } else {
        const availableSites = sites.map((s: any) =>
          s.siteUrl.replace('sc-domain:', '').replace('https://', '').replace('http://', '').replace(/\/$/, '')
        );
        res.status(404).json({
          error: 'domain_not_found',
          message: `The connected Google account does not have access to "${workspace.domain}" in Search Console. Please reconnect with a Google account that has access to this domain.`,
          availableSites,
          expectedDomain: workspace.domain,
        });
        return;
      }
    }

    let endDate: Date;
    let startDate: Date;
    if (customStart && customEnd) {
      startDate = new Date(customStart + 'T00:00:00');
      endDate = new Date(customEnd + 'T00:00:00');
    } else {
      endDate = new Date();
      startDate = new Date();
      startDate.setDate(startDate.getDate() - validDays);
    }

    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    const summaryRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl!)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: formatDate(startDate),
          endDate: formatDate(endDate),
          dimensions: ['date'],
          rowLimit: customStart ? 1000 : validDays,
        }),
      }
    );

    const queriesRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl!)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: formatDate(startDate),
          endDate: formatDate(endDate),
          dimensions: ['query'],
          rowLimit: 10,
        }),
      }
    );

    const pagesRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl!)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: formatDate(startDate),
          endDate: formatDate(endDate),
          dimensions: ['page'],
          rowLimit: 10,
        }),
      }
    );

    const [summaryData, queriesData, pagesData] = await Promise.all([
      summaryRes.ok ? summaryRes.json() : { rows: [] },
      queriesRes.ok ? queriesRes.json() : { rows: [] },
      pagesRes.ok ? pagesRes.json() : { rows: [] },
    ]);

    const dailyData = (summaryData.rows || []).map((row: any) => ({
      date: row.keys[0],
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: Math.round(row.ctr * 10000) / 100,
      position: Math.round(row.position * 10) / 10,
    }));

    const totals = dailyData.reduce(
      (acc: any, row: any) => ({
        clicks: acc.clicks + row.clicks,
        impressions: acc.impressions + row.impressions,
      }),
      { clicks: 0, impressions: 0 }
    );

    const avgPosition =
      dailyData.length > 0
        ? Math.round(
            (dailyData.reduce((sum: number, r: any) => sum + r.position, 0) / dailyData.length) * 10
          ) / 10
        : 0;

    const avgCtr =
      totals.impressions > 0
        ? Math.round((totals.clicks / totals.impressions) * 10000) / 100
        : 0;

    res.json({
      siteUrl,
      period: { start: formatDate(startDate), end: formatDate(endDate) },
      totals: { ...totals, avgPosition, avgCtr },
      daily: dailyData,
      topQueries: (queriesData.rows || []).slice(0, 10).map((row: any) => ({
        query: row.keys[0],
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: Math.round(row.ctr * 10000) / 100,
        position: Math.round(row.position * 10) / 10,
      })),
      topPages: (pagesData.rows || []).slice(0, 10).map((row: any) => ({
        page: row.keys[0],
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: Math.round(row.ctr * 10000) / 100,
        position: Math.round(row.position * 10) / 10,
      })),
    });
  } catch (error: any) {
    console.error('[integrations/gsc/data]', error.message);
    res.status(500).json({ error: 'Failed to fetch GSC data' });
  }
});

// ── 8. POST /api/integrations/gsc/suggest-prompts ───────────────────

router.post('/gsc/suggest-prompts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i: any) => i.type === 'gsc');
    if (!integration) {
      res.status(400).json({ error: 'GSC not connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Token expired. Please reconnect GSC.' });
      return;
    }

    // Resolve siteUrl
    let siteUrl: string = integration.siteUrl ?? '';
    if (!siteUrl) {
      const sitesRes = await fetch('https://www.googleapis.com/webmasters/v3/sites', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!sitesRes.ok) {
        res.status(500).json({ error: 'Failed to fetch sites from GSC' });
        return;
      }
      const sitesData = await sitesRes.json();
      const sites = sitesData.siteEntry || [];
      const domain = workspace.domain.toLowerCase().replace(/^www\./, '');

      let match = sites.find((s: any) => s.siteUrl.toLowerCase() === `sc-domain:${domain}`);
      if (!match) {
        match = sites.find((s: any) => {
          const url = s.siteUrl.toLowerCase();
          return (
            url === `https://${domain}/` ||
            url === `https://www.${domain}/` ||
            url === `http://${domain}/` ||
            url === `http://www.${domain}/`
          );
        });
      }
      if (match) {
        siteUrl = match.siteUrl;
        await prisma.integration.update({ where: { id: integration.id }, data: { siteUrl } });
      } else {
        res.status(404).json({
          error: 'domain_not_found',
          message: `Domain "${workspace.domain}" not found in GSC.`,
        });
        return;
      }
    }

    // Fetch 25,000 queries from GSC (max)
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 28);
    const fmt = (d: Date) => d.toISOString().split('T')[0];

    const gscRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: fmt(startDate),
          endDate: fmt(endDate),
          dimensions: ['query'],
          rowLimit: 25000,
        }),
      }
    );

    if (!gscRes.ok) {
      const err = await gscRes.text();
      console.error('[GSC suggest] API error:', err);
      res.status(500).json({ error: 'Failed to fetch GSC data' });
      return;
    }

    const gscData = await gscRes.json();
    const rows: GSCRow[] = gscData.rows || [];

    if (rows.length === 0) {
      res.json({
        suggestions: [],
        meta: { totalFetched: 0, afterFiltering: 0, finalCount: 0, categories: {} },
      });
      return;
    }

    // Build terms
    const competitorsData = await prisma.competitor.findMany({
      where: { workspaceId: workspace.id },
      select: { domain: true, name: true },
    });

    const brandTerms = buildBrandTerms(workspace.domain, workspace.name);
    const competitorTerms = buildCompetitorTerms(competitorsData);

    // Phase 1: Filter
    const filtered = filterQueries(rows, brandTerms);

    // Compute percentiles
    const impressionsSorted = filtered.map((r) => r.impressions).sort((a, b) => a - b);
    const imp90th = impressionsSorted[Math.floor(impressionsSorted.length * 0.9)] || 100;

    // Phase 2: Score
    const scored = filtered.map((r) => scoreQuery(r, imp90th, competitorTerms));

    // Phase 3: Balance
    const balanced = balanceSelection(scored, 50);

    // Remove duplicates against existing prompts
    const existingPrompts = await prisma.prompt.findMany({
      where: { scanReport: { workspaceId: workspace.id } },
      select: { query: true },
    });
    const existingSet = new Set(existingPrompts.map((p) => p.query.toLowerCase()));
    const fresh = balanced.filter((s) => !existingSet.has(s.query.toLowerCase()));

    // Category counts
    const categories: Record<string, number> = {};
    for (const s of fresh) {
      categories[s.category] = (categories[s.category] || 0) + 1;
    }

    res.json({
      suggestions: fresh,
      meta: {
        totalFetched: rows.length,
        afterFiltering: filtered.length,
        finalCount: fresh.length,
        categories,
      },
    });
  } catch (error: any) {
    console.error('[integrations/gsc/suggest-prompts]', error.message);
    res.status(500).json({ error: 'Failed to generate prompt suggestions' });
  }
});

// ── 9. GET /api/integrations/ga4/data ───────────────────────────────

router.get('/ga4/data', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);

    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i) => i.type === 'ga4');
    if (!integration) {
      res.status(400).json({ error: 'GA4 not connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'GA4 token expired. Please reconnect.' });
      return;
    }

    // Get date range from query params (supports custom startDate/endDate)
    const customStart = req.query.startDate as string | undefined;
    const customEnd = req.query.endDate as string | undefined;
    const days = parseInt((req.query.days as string) || '28');
    const validDays = [7, 14, 28, 90].includes(days) ? days : 28;
    const startDate = customStart || `${validDays}daysAgo`;
    const endDate = customEnd || 'today';

    // Auto-detect property ID matching workspace domain
    let propertyId = integration.propertyId;
    if (!propertyId) {
      try {
        const accountsRes = await fetch(
          'https://analyticsadmin.googleapis.com/v1beta/accountSummaries',
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );

        if (!accountsRes.ok) {
          const errText = await accountsRes.text();
          console.error('[GA4] Failed to fetch accounts:', accountsRes.status, errText);

          if (errText.includes('has not been used') || errText.includes('is disabled')) {
            res.status(403).json({
              error: 'api_not_enabled',
              message: 'Google Analytics Admin API is not enabled. Please enable it in your Google Cloud Console, then try again.',
            });
            return;
          }
          res.status(500).json({ error: 'Failed to fetch GA4 accounts' });
          return;
        }

        const accountsData = await accountsRes.json();
        const summaries = accountsData.accountSummaries || [];

        // ONLY match workspace domain - do NOT fallback to random properties
        const domain = workspace.domain.toLowerCase();
        let foundProperty: string | null = null;
        const availableProperties: string[] = [];

        for (const account of summaries) {
          for (const prop of account.propertySummaries || []) {
            const displayName = (prop.displayName || '').toLowerCase();
            availableProperties.push(prop.displayName || prop.property);

            if (displayName.includes(domain) || domain.includes(displayName.replace(/\s/g, ''))) {
              foundProperty = prop.property;
              break;
            }
          }
          if (foundProperty) break;
        }

        if (!foundProperty) {
          // Check data streams in parallel for all properties
          const allProps = summaries.flatMap((a: any) => a.propertySummaries || []);
          const streamChecks = await Promise.all(
            allProps.map(async (prop: any) => {
              try {
                const streamsRes = await fetch(
                  `https://analyticsadmin.googleapis.com/v1beta/${prop.property}/dataStreams`,
                  { headers: { Authorization: `Bearer ${accessToken}` } }
                );
                if (streamsRes.ok) {
                  const streamsData = await streamsRes.json();
                  for (const stream of streamsData.dataStreams || []) {
                    const streamUrl = (stream.webStreamData?.defaultUri || '').toLowerCase();
                    if (streamUrl.includes(domain)) {
                      return prop.property;
                    }
                  }
                }
              } catch {}
              return null;
            })
          );
          foundProperty = streamChecks.find((p: any) => p !== null) || null;
        }

        if (!foundProperty) {
          res.status(404).json({
            error: 'domain_not_found',
            message: `The connected Google account does not have a GA4 property for "${workspace.domain}". Please reconnect with a Google account that has access to this domain's analytics.`,
            availableProperties,
            expectedDomain: workspace.domain,
          });
          return;
        }

        propertyId = foundProperty.replace('properties/', '');
        await prisma.integration.update({
          where: { id: integration.id },
          data: { propertyId },
        });
      } catch (err) {
        console.error('[GA4] Error detecting property:', err);
        res.status(500).json({ error: 'Error detecting GA4 property' });
        return;
      }
    }

    const propertyPath = `properties/${propertyId}`;

    const reportRes = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'date' }],
          metrics: [
            { name: 'activeUsers' },
            { name: 'sessions' },
            { name: 'screenPageViews' },
            { name: 'bounceRate' },
            { name: 'averageSessionDuration' },
          ],
          orderBys: [{ dimension: { dimensionName: 'date' } }],
        }),
      }
    );

    if (!reportRes.ok) {
      const errText = await reportRes.text();
      console.error('[GA4] Report API error:', reportRes.status, errText);
      if (errText.includes('has not been used') || errText.includes('PERMISSION_DENIED') || errText.includes('accessNotConfigured')) {
        res.status(403).json({
          error: 'api_not_enabled',
          message: 'Google Analytics Data API is not enabled. Please enable it in your Google Cloud Console.',
        });
        return;
      }
      res.status(500).json({ error: 'Failed to fetch GA4 report data' });
      return;
    }

    const sourceRes = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'sessionDefaultChannelGroup' }],
          metrics: [
            { name: 'activeUsers' },
            { name: 'sessions' },
          ],
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: 500,
        }),
      }
    );

    const pagesRes = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'pagePath' }],
          metrics: [
            { name: 'screenPageViews' },
            { name: 'activeUsers' },
          ],
          orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
          limit: 500,
        }),
      }
    );

    const [reportData, sourceData, pagesData] = await Promise.all([
      reportRes.json(),
      sourceRes.ok ? sourceRes.json() : { rows: [] },
      pagesRes.ok ? pagesRes.json() : { rows: [] },
    ]);

    const daily = (reportData.rows || []).map((row: any) => {
      const dateStr = row.dimensionValues[0].value;
      return {
        date: `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`,
        users: parseInt(row.metricValues[0].value),
        sessions: parseInt(row.metricValues[1].value),
        pageViews: parseInt(row.metricValues[2].value),
        bounceRate: Math.round(parseFloat(row.metricValues[3].value) * 100) / 100,
        avgSessionDuration: Math.round(parseFloat(row.metricValues[4].value)),
      };
    });

    const totals = daily.reduce(
      (acc: any, row: any) => ({
        users: acc.users + row.users,
        sessions: acc.sessions + row.sessions,
        pageViews: acc.pageViews + row.pageViews,
      }),
      { users: 0, sessions: 0, pageViews: 0 }
    );

    const avgBounceRate =
      daily.length > 0
        ? Math.round(
            (daily.reduce((sum: number, r: any) => sum + r.bounceRate, 0) / daily.length) * 100
          ) / 100
        : 0;

    const sources = (sourceData.rows || []).map((row: any) => ({
      channel: row.dimensionValues[0].value,
      users: parseInt(row.metricValues[0].value),
      sessions: parseInt(row.metricValues[1].value),
    }));

    const topPages = (pagesData.rows || []).map((row: any) => ({
      page: row.dimensionValues[0].value,
      pageViews: parseInt(row.metricValues[0].value),
      users: parseInt(row.metricValues[1].value),
    }));

    res.json({
      propertyId,
      totals: { ...totals, avgBounceRate },
      daily,
      sources,
      topPages,
    });
  } catch (err: any) {
    console.error('[GA4] Unexpected error:', err);
    res.status(500).json({ error: 'Unexpected error fetching GA4 data' });
  }
});

// ── 10. GET /api/integrations/ga4/ai-traffic ────────────────────────

router.get('/ga4/ai-traffic', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i: any) => i.type === 'ga4');
    if (!integration) {
      res.status(400).json({ error: 'GA4 not connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'GA4 token expired' });
      return;
    }

    if (!integration.propertyId) {
      res.status(400).json({ error: 'No GA4 property configured. Please load the regular GA4 data first.' });
      return;
    }

    const propertyPath = `properties/${integration.propertyId}`;
    const customStart = req.query.startDate as string | undefined;
    const customEnd = req.query.endDate as string | undefined;
    const sourceFilter = req.query.source as string | undefined;
    const days = parseInt((req.query.days as string) || '28');
    const validDays = [7, 14, 28, 90].includes(days) ? days : 28;
    const startDate = customStart || `${validDays}daysAgo`;
    const endDate = customEnd || 'today';

    // Build OR filter for AI source keywords (optionally filtered to a single source)
    const filteredSources = sourceFilter
      ? AI_SOURCES.filter((ai) => ai.name === sourceFilter)
      : AI_SOURCES;

    const aiFilterExpressions = filteredSources.flatMap((ai) =>
      ai.keys.map((key) => ({
        filter: {
          fieldName: 'sessionSource',
          stringFilter: { matchType: 'CONTAINS', value: key, caseSensitive: false },
        },
      }))
    );

    const dimensionFilter = {
      orGroup: { expressions: aiFilterExpressions },
    };

    // Query 1: Daily AI visitors by source
    const dailyPromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'date' }, { name: 'sessionSource' }],
          metrics: [
            { name: 'sessions' },
            { name: 'activeUsers' },
            { name: 'engagedSessions' },
            { name: 'averageSessionDuration' },
          ],
          dimensionFilter,
          orderBys: [{ dimension: { dimensionName: 'date' } }],
          limit: 10000,
        }),
      }
    );

    // Query 2: Pages with AI source data
    const pagesPromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'pagePath' }, { name: 'sessionSource' }],
          metrics: [
            { name: 'sessions' },
            { name: 'engagedSessions' },
            { name: 'activeUsers' },
            { name: 'averageSessionDuration' },
          ],
          dimensionFilter,
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: 10000,
        }),
      }
    );

    // Query 3: Country breakdown
    const countryPromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'country' }],
          metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
          dimensionFilter,
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: 50,
        }),
      }
    );

    // Query 4: Device category breakdown
    const devicePromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'deviceCategory' }],
          metrics: [{ name: 'sessions' }],
          dimensionFilter,
          limit: 10,
        }),
      }
    );

    // Query 5: Browser breakdown
    const browserPromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          dimensions: [{ name: 'browser' }],
          metrics: [{ name: 'sessions' }],
          dimensionFilter,
          orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
          limit: 15,
        }),
      }
    );

    // Query 6: Total unique users (accurate count without date dimension)
    const totalUsersPromise = fetch(
      `https://analyticsdata.googleapis.com/v1beta/${propertyPath}:runReport`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateRanges: [{ startDate, endDate }],
          metrics: [{ name: 'activeUsers' }],
          dimensionFilter,
        }),
      }
    );

    const [dailyRes, pagesRes, countryRes, deviceRes, browserRes, totalUsersRes] = await Promise.all([
      dailyPromise, pagesPromise, countryPromise, devicePromise, browserPromise, totalUsersPromise,
    ]);
    const [dailyData, pagesData, countryData, deviceData, browserData, totalUsersData] = await Promise.all([
      dailyRes.json(), pagesRes.json(), countryRes.json(), deviceRes.json(), browserRes.json(), totalUsersRes.json(),
    ]);

    // Process daily data - group by date and AI source name
    const dailyMap: Record<string, Record<string, number>> = {};
    const sourceTotals: Record<string, number> = {};

    for (const row of dailyData.rows || []) {
      const dateStr = row.dimensionValues[0].value;
      const source = row.dimensionValues[1].value;
      const sessions = parseInt(row.metricValues[0].value);
      const aiName = matchAISource(source);
      if (!aiName) continue;

      const dateKey = `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`;
      if (!dailyMap[dateKey]) dailyMap[dateKey] = {};
      dailyMap[dateKey][aiName] = (dailyMap[dateKey][aiName] || 0) + sessions;
      sourceTotals[aiName] = (sourceTotals[aiName] || 0) + sessions;
    }

    const daily = Object.keys(dailyMap)
      .sort()
      .map((date) => ({ date, ...dailyMap[date] }));

    const totalSessions = Object.values(sourceTotals).reduce((a, b) => a + b, 0);
    const sources = Object.entries(sourceTotals)
      .sort((a, b) => b[1] - a[1])
      .map(([name, sessions]) => ({
        name,
        sessions,
        percentage: totalSessions > 0 ? Math.round((sessions / totalSessions) * 1000) / 10 : 0,
        color: AI_SOURCES.find((s) => s.name === name)?.color || '#888',
      }));

    // Process pages data
    const pageMap: Record<
      string,
      { sessions: number; engaged: number; users: number; sources: Set<string>; weightedDuration: number }
    > = {};

    for (const row of pagesData.rows || []) {
      const page = row.dimensionValues[0].value;
      const source = row.dimensionValues[1].value;
      const sessions = parseInt(row.metricValues[0].value);
      const engaged = parseInt(row.metricValues[1].value);
      const users = parseInt(row.metricValues[2].value);
      const avgDuration = parseFloat(row.metricValues[3].value);
      const aiName = matchAISource(source);
      if (!aiName) continue;

      if (!pageMap[page]) {
        pageMap[page] = { sessions: 0, engaged: 0, users: 0, sources: new Set(), weightedDuration: 0 };
      }
      pageMap[page].sessions += sessions;
      pageMap[page].engaged += engaged;
      pageMap[page].users += users;
      pageMap[page].sources.add(aiName);
      pageMap[page].weightedDuration += avgDuration * sessions;
    }

    const pages = Object.entries(pageMap)
      .map(([page, data]) => ({
        page,
        sessions: data.sessions,
        engaged: data.engaged,
        users: data.users,
        avgDuration: data.sessions > 0 ? Math.round(data.weightedDuration / data.sessions) : 0,
        sources: Array.from(data.sources),
      }))
      .sort((a, b) => b.sessions - a.sessions);

    // Process country data
    const countries = (countryData.rows || []).map((row: any) => ({
      country: row.dimensionValues[0].value,
      sessions: parseInt(row.metricValues[0].value),
      users: parseInt(row.metricValues[1].value),
    }));

    // Process device data
    const totalDeviceSessions = (deviceData.rows || []).reduce(
      (acc: number, row: any) => acc + parseInt(row.metricValues[0].value), 0
    );
    const devices = (deviceData.rows || []).map((row: any) => {
      const sessions = parseInt(row.metricValues[0].value);
      return {
        device: row.dimensionValues[0].value,
        sessions,
        percentage: totalDeviceSessions > 0 ? Math.round((sessions / totalDeviceSessions) * 1000) / 10 : 0,
      };
    });

    // Process browser data
    const totalBrowserSessions = (browserData.rows || []).reduce(
      (acc: number, row: any) => acc + parseInt(row.metricValues[0].value), 0
    );
    const browsers = (browserData.rows || []).map((row: any) => {
      const sessions = parseInt(row.metricValues[0].value);
      return {
        browser: row.dimensionValues[0].value,
        sessions,
        percentage: totalBrowserSessions > 0 ? Math.round((sessions / totalBrowserSessions) * 1000) / 10 : 0,
      };
    });

    // Total unique users
    const totalUsers = totalUsersData.rows?.[0]?.metricValues?.[0]?.value
      ? parseInt(totalUsersData.rows[0].metricValues[0].value)
      : 0;

    res.json({
      daily,
      sources,
      pages,
      totalSessions,
      totalUsers,
      aiSourceDefinitions: AI_SOURCES.map((s) => ({ name: s.name, color: s.color })),
      countries,
      devices,
      browsers,
    });
  } catch (err: any) {
    console.error('[GA4 AI Traffic] Error:', err);
    res.status(500).json({ error: 'Failed to fetch AI traffic data' });
  }
});

// ── 11. GET /api/integrations/bing/data ─────────────────────────────

router.get('/bing/data', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const workspace = await getActiveWorkspace(req.userId!);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const integration = workspace.integrations.find((i) => i.type === 'bing');
    if (!integration) {
      res.status(400).json({ error: 'Bing not connected' });
      return;
    }

    const accessToken = await getValidBingToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Token expired. Please reconnect Bing Webmaster Tools.' });
      return;
    }

    // Find site matching workspace domain
    let siteUrl: string | null = integration.siteUrl ?? null;
    if (!siteUrl) {
      const sitesRes = await fetch(`${BING_API_BASE}/GetUserSites`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!sitesRes.ok) {
        console.error('[bing] Failed to fetch sites:', await sitesRes.text());
        res.status(500).json({ error: 'Failed to fetch sites from Bing' });
        return;
      }

      const sitesRaw = await sitesRes.json();
      console.log('[bing] GetUserSites raw response:', JSON.stringify(sitesRaw).slice(0, 500));
      const sites = unwrapBingResponse(sitesRaw);
      const sitesArray = Array.isArray(sites) ? sites : [];
      console.log('[bing] Sites found:', sitesArray.length, sitesArray.map((s: any) => s.Url || s.url));
      const domain = workspace.domain.toLowerCase().replace(/^www\./, '');

      // Match site URL
      const match = sitesArray.find((s: any) => {
        const sUrl = (s.Url || s.url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '').replace(/^www\./, '');
        return sUrl === domain;
      });

      if (match) {
        siteUrl = match.Url || match.url;
        await prisma.integration.update({
          where: { id: integration.id },
          data: { siteUrl },
        });
      } else {
        const availableSites = sitesArray.map((s: any) =>
          (s.Url || s.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '')
        );
        res.status(404).json({
          error: 'domain_not_found',
          message: `The connected Bing account does not have access to "${workspace.domain}". Please verify the domain in Bing Webmaster Tools.`,
          availableSites,
          expectedDomain: workspace.domain,
        });
        return;
      }
    }

    // Get date range
    const days = parseInt((req.query.days as string) || '28');
    const validDays = [7, 14, 28, 90].includes(days) ? days : 28;

    // Fetch data from Bing API
    const [trafficData, queryData, pageData] = await Promise.all([
      bingApiCall('GetRankAndTrafficStats', siteUrl!, accessToken),
      bingApiCall('GetQueryStats', siteUrl!, accessToken),
      bingApiCall('GetPageStats', siteUrl!, accessToken),
    ]);

    // Debug: log first entry of each dataset
    console.log('[bing] trafficData sample:', JSON.stringify(Array.isArray(trafficData) ? trafficData.slice(0, 2) : trafficData).slice(0, 600));
    console.log('[bing] queryData sample:', JSON.stringify(Array.isArray(queryData) ? queryData.slice(0, 1) : queryData).slice(0, 400));
    console.log('[bing] pageData sample:', JSON.stringify(Array.isArray(pageData) ? pageData.slice(0, 1) : pageData).slice(0, 400));

    // Process traffic stats (filter by date range)
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - validDays);

    // trafficData might be an array of daily entries, or it might be nested
    let trafficArray: any[] = [];
    if (Array.isArray(trafficData)) {
      trafficArray = trafficData;
    } else if (trafficData && Array.isArray(trafficData.TrafficStats)) {
      trafficArray = trafficData.TrafficStats;
    } else if (trafficData && Array.isArray(trafficData.Data)) {
      trafficArray = trafficData.Data;
    }

    console.log('[bing] trafficArray length:', trafficArray.length, 'first keys:', trafficArray[0] ? Object.keys(trafficArray[0]) : 'empty');

    const dailyRaw = trafficArray
      .map((entry: any) => {
        const d = parseBingDate(entry.Date || entry.date);
        return d ? { ...entry, _parsed: d } : null;
      })
      .filter((entry: any) => entry && entry._parsed >= cutoffDate)
      .sort((a: any, b: any) => a._parsed.getTime() - b._parsed.getTime());

    console.log('[bing] dailyRaw after filter:', dailyRaw.length, 'entries (cutoff:', cutoffDate.toISOString(), ')');

    const daily = dailyRaw.map((entry: any) => ({
      date: entry._parsed.toISOString().split('T')[0],
      clicks: entry.Clicks ?? entry.clicks ?? 0,
      impressions: entry.Impressions ?? entry.impressions ?? 0,
    }));

    const totals = daily.reduce(
      (acc: any, row: any) => ({
        clicks: acc.clicks + row.clicks,
        impressions: acc.impressions + row.impressions,
      }),
      { clicks: 0, impressions: 0 }
    );

    const avgCtr = totals.impressions > 0
      ? Math.round((totals.clicks / totals.impressions) * 10000) / 100
      : 0;

    // Process query stats
    const topQueries = (queryData || [])
      .slice(0, 10)
      .map((q: any) => ({
        query: q.Query || q.query || '',
        clicks: q.Clicks || 0,
        impressions: q.Impressions || 0,
        ctr: q.Impressions > 0 ? Math.round((q.Clicks / q.Impressions) * 10000) / 100 : 0,
        position: q.AvgImpressionPosition ? Math.round(q.AvgImpressionPosition * 10) / 10 : 0,
      }));

    // Process page stats
    const topPages = (pageData || [])
      .slice(0, 10)
      .map((p: any) => ({
        page: p.Query || p.Url || p.url || '',
        clicks: p.Clicks || 0,
        impressions: p.Impressions || 0,
        ctr: p.Impressions > 0 ? Math.round((p.Clicks / p.Impressions) * 10000) / 100 : 0,
        position: p.AvgImpressionPosition ? Math.round(p.AvgImpressionPosition * 10) / 10 : 0,
      }));

    res.json({
      siteUrl,
      period: {
        start: cutoffDate.toISOString().split('T')[0],
        end: new Date().toISOString().split('T')[0],
      },
      totals: { ...totals, avgCtr, avgPosition: 0 },
      daily,
      topQueries,
      topPages,
    });
  } catch (error: any) {
    console.error('[integrations/bing/data]', error.message);
    res.status(500).json({ error: 'Failed to fetch Bing data' });
  }
});

export default router;
