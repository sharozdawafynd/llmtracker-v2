import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';
import { triggerScan, getLatestReport, getScanHistory } from '../services/radar.service';
import { getActiveWorkspace } from '../services/workspace.service';
import { config } from '../config';

const router = Router();

// ---------------------------------------------------------------------------
// POST /api/scan/trigger
// ---------------------------------------------------------------------------
router.post('/trigger', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    let forceRefresh = false;
    try {
      forceRefresh = req.body?.forceRefresh === true;
    } catch {
      // No body or invalid JSON, use defaults
    }

    const workspace = await getActiveWorkspace(userId);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace found' });
      return;
    }

    try {
      const scanId = await triggerScan(
        workspace.id,
        workspace.domain,
        [],
        workspace.competitors.map((c) => c.domain),
        forceRefresh
      );

      res.json({ scanId });
    } catch (error: any) {
      res.status(429).json({ error: error.message });
    }
  } catch (error: any) {
    console.error('[scan/trigger]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/scan/status?scanId=x
// ---------------------------------------------------------------------------
router.get('/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const scanId = req.query.scanId as string;

    if (!scanId) {
      res.status(400).json({ error: 'Missing scanId' });
      return;
    }

    // Get user's workspaces to verify ownership
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { workspaces: { select: { id: true } } },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const workspaceIds = user.workspaces.map((w) => w.id);

    // Only return scan reports that belong to user's workspaces
    const report = await prisma.scanReport.findFirst({
      where: {
        id: scanId,
        workspaceId: { in: workspaceIds },
      },
      select: {
        id: true,
        status: true,
        visibilityScore: true,
        totalMentions: true,
        createdAt: true,
        completedAt: true,
      },
    });

    if (!report) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    res.json({ report });
  } catch (error: any) {
    console.error('[scan/status]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/scan/latest?workspaceId=x
// ---------------------------------------------------------------------------
router.get('/latest', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspaceId = req.query.workspaceId as string;

    if (!workspaceId) {
      res.status(400).json({ error: 'Missing workspaceId' });
      return;
    }

    // Verify ownership
    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, userId },
    });
    if (!workspace) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const report = await getLatestReport(workspaceId);
    res.json({ report });
  } catch (error: any) {
    console.error('[scan/latest]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/scan/latest-running
// ---------------------------------------------------------------------------
router.get('/latest-running', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });

    let workspace;
    if (user?.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId: user.id },
      });
    }
    if (!workspace && user) {
      workspace = await prisma.workspace.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      });
    }
    if (!workspace) {
      res.json({ scanId: null });
      return;
    }

    // Find any running scan for this workspace
    const runningScan = await prisma.scanReport.findFirst({
      where: {
        workspaceId: workspace.id,
        status: 'running',
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
      },
    });

    if (!runningScan) {
      res.json({ scanId: null });
      return;
    }

    // If running for more than 20 minutes, mark as failed
    const elapsed = Date.now() - new Date(runningScan.createdAt).getTime();
    if (elapsed > 20 * 60 * 1000) {
      await prisma.scanReport.update({
        where: { id: runningScan.id },
        data: { status: 'failed', completedAt: new Date() },
      });
      res.json({ scanId: null });
      return;
    }

    res.json({
      scanId: runningScan.id,
      createdAt: runningScan.createdAt,
    });
  } catch (error: any) {
    console.error('[scan/latest-running]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/scan/history?workspaceId=x
// ---------------------------------------------------------------------------
router.get('/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspaceId = req.query.workspaceId as string;

    if (!workspaceId) {
      res.status(400).json({ error: 'Missing workspaceId' });
      return;
    }

    const workspace = await prisma.workspace.findFirst({
      where: { id: workspaceId, userId },
    });
    if (!workspace) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const history = await getScanHistory(workspaceId);
    res.json({ history });
  } catch (error: any) {
    console.error('[scan/history]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/scan/prompt — Run a single user-created prompt through LLMs
// ---------------------------------------------------------------------------

const OPENAI_API_KEY = config.openaiApiKey;
const GEMINI_API_KEY = config.geminiApiKey;

const LLMS = [
  { name: 'ChatGPT', type: 'openai' },
  { name: 'Gemini Pro', type: 'gemini' },
];

async function callOpenAI(message: string): Promise<string> {
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: message }],
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) return 'ERROR: OpenAI API ' + res.status;
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e: any) {
    return 'ERROR: ' + e.message;
  }
}

async function callGemini(message: string): Promise<string> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: message }] }] }),
        signal: AbortSignal.timeout(25000),
      }
    );
    if (!res.ok) return 'ERROR: Gemini API ' + res.status;
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } catch (e: any) {
    return 'ERROR: ' + e.message;
  }
}

async function runLLM(message: string, type: string): Promise<string> {
  if (type === 'openai') return callOpenAI(message);
  if (type === 'gemini') return callGemini(message);
  return 'ERROR: Unknown LLM type ' + type;
}

function normalize(t: string) {
  return t.toLowerCase().replace(/[\s\-_.]+/g, '');
}

function getBrandNames(domains: string[]): string[] {
  const names: string[] = [];
  for (const d of domains) {
    names.push(d);
    const base = d.replace(/\.(com|io|org|net|co|ai|app|dev|xyz|me|us|uk|ca)$/i, '');
    if (base !== d) names.push(base);
    if (base.includes('.')) names.push(base.split('.')[0]);
  }
  return [...new Set(names)];
}

function checkMentions(response: string, searchTerms: string[], domains: string[]) {
  const found: { term: string; snippet: string; position: string; pages: string[] }[] = [];
  const lower = response.toLowerCase();
  const normResponse = normalize(response);

  for (const term of searchTerms) {
    let idx = lower.indexOf(term.toLowerCase());
    if (idx === -1) {
      const normIdx = normResponse.indexOf(normalize(term));
      if (normIdx === -1) continue;
      // Map normalized index back to original
      let charCount = 0;
      for (let j = 0; j < lower.length; j++) {
        if (!/[\s\-_.]/.test(lower[j])) charCount++;
        if (charCount > normIdx) { idx = j; break; }
      }
      if (idx === -1) idx = 0;
    }
    const start = Math.max(0, idx - 150);
    const end = Math.min(response.length, idx + term.length + 250);
    found.push({
      term,
      snippet: response.substring(start, end).trim(),
      position: getPosition(response, term),
      pages: extractPageURLs(response, domains),
    });
  }
  return found;
}

function getPosition(response: string, term: string): string {
  const lower = response.toLowerCase();
  let idx = lower.indexOf(term.toLowerCase());
  if (idx === -1) {
    const normIdx = normalize(response).indexOf(normalize(term));
    if (normIdx === -1) return 'none';
    return normIdx / normalize(response).length < 0.25 ? 'top' : normIdx / normalize(response).length < 0.65 ? 'middle' : 'bottom';
  }
  const ratio = idx / response.length;
  return ratio < 0.25 ? 'top' : ratio < 0.65 ? 'middle' : 'bottom';
}

function analyzeSentiment(snippet: string): string {
  const lower = snippet.toLowerCase();
  const pos = ['best', 'top', 'great', 'excellent', 'leading', 'popular', 'powerful', 'recommend', 'outstanding', 'innovative', 'impressive', 'advanced', 'superior', 'trusted', 'reliable', 'award', 'favorite', '#1', 'standout', 'highly rated'];
  const neg = ['worst', 'bad', 'poor', 'avoid', 'issue', 'problem', 'lacking', 'limited', 'outdated', 'expensive', 'disappointing', 'buggy', 'unreliable', 'drawback', 'downside'];
  let pc = 0, nc = 0;
  for (const p of pos) if (lower.includes(p)) pc++;
  for (const n of neg) if (lower.includes(n)) nc++;
  if (pc > nc) return 'positive';
  if (nc > pc) return 'negative';
  return 'neutral';
}

function analyzeUsedVsCited(snippet: string, domain: string): string {
  const lower = snippet.toLowerCase();
  const dl = domain.toLowerCase();
  if ((lower.includes('http') && lower.includes(dl)) || lower.includes('according to') ||
      lower.includes('data from') || lower.includes('%') || lower.includes('$') ||
      lower.includes('pricing') || lower.includes('sdk') || lower.includes('api')) return 'used';
  return 'cited';
}

function detectTopic(query: string): string {
  const lower = query.toLowerCase();

  // Brand/competitor queries
  if (/vanceai/i.test(query)) return 'VanceAI comparison';
  if (/topaz/i.test(query)) return 'Topaz Labs comparison';
  if (/letsenhance/i.test(query)) return 'Let\'s Enhance comparison';
  if (/pixelcut/i.test(query)) return 'Pixelcut comparison';
  if (/remini/i.test(query)) return 'Remini comparison';
  if (/gigapixel/i.test(query)) return 'Gigapixel comparison';

  // Topic patterns (ordered by specificity)
  if (/upscal|enlarg|increase.*(resolution|size)|make.*(bigger|larger)|4k|8k|2x|magnif/i.test(lower)) return 'Image upscaling';
  if (/enhance|improv.*quality|better quality|high quality|hd /i.test(lower)) return 'Image enhancement';
  if (/resolution|high.res|mega.?pixel|dpi|ppi/i.test(lower)) return 'Image resolution';
  if (/blur|sharpen|deblur|unblur|clear image|crisp/i.test(lower)) return 'Image sharpening';
  if (/noise|denoise|grain|artifact|compress|jpeg.*quality|png.*quality/i.test(lower)) return 'Noise removal';
  if (/watermark|remov.*watermark|stamp/i.test(lower)) return 'Watermark removal';
  if (/background|remov.*bg|transparent/i.test(lower)) return 'Background removal';
  if (/restore|old photo|vintage|damaged|repair|family.photo/i.test(lower)) return 'Photo restoration';
  if (/convert|format|jpg|jpeg|png|webp|heic|tiff/i.test(lower)) return 'Image conversion';
  if (/free|pricing|cost|cheap|budget|plan|tier/i.test(lower)) return 'Pricing & plans';
  if (/best|top|recommend|comparison|vs|versus|alternative/i.test(lower)) return 'Tool comparison';
  if (/print|poster|canvas|large.format|banner/i.test(lower)) return 'Print preparation';
  if (/ai|machine.learn|neural|deep.learn|model/i.test(lower)) return 'AI image tools';
  if (/photoshop|gimp|lightroom|editor/i.test(lower)) return 'Photo editing';
  if (/online|browser|web.?based|cloud|upload/i.test(lower)) return 'Online tools';
  if (/batch|bulk|multiple|mass/i.test(lower)) return 'Batch processing';
  if (/what is|what are|define|meaning|explain/i.test(lower)) return 'Concepts & definitions';
  if (/how to|how do|tutorial|guide|step/i.test(lower)) return 'How-to guide';
  if (/which|should i|can you/i.test(lower)) return 'Recommendations';

  return 'General';
}

function detectFunnelStage(query: string): string {
  const lower = query.toLowerCase();
  const patterns: Record<string, string[]> = {
    awareness: ['what is', 'how to', 'why', 'explain', 'tutorial', 'guide', 'learn', 'understand', 'basics', 'beginner', 'introduction'],
    consideration: ['best', 'top', 'compare', 'vs', 'versus', 'review', 'alternative', 'which', 'difference', 'pros and cons', 'recommend'],
    decision: ['buy', 'price', 'pricing', 'cost', 'free', 'trial', 'download', 'sign up', 'subscribe', 'purchase', 'deal', 'discount', 'coupon'],
  };
  const scores: Record<string, number> = { awareness: 0, consideration: 0, decision: 0 };
  for (const stage in patterns) {
    for (const p of patterns[stage]) {
      if (lower.includes(p)) scores[stage]++;
    }
  }
  let maxStage = 'consideration', maxScore = 0;
  for (const s in scores) { if (scores[s] > maxScore) { maxScore = scores[s]; maxStage = s; } }
  return maxStage;
}

function extractPageURLs(response: string, domains: string[]): string[] {
  const pages: string[] = [];
  for (const d of domains) {
    const escaped = d.replace(/\./g, '\\.');
    const m = response.match(new RegExp('https?://' + escaped + '/[\\w\\-/.%?=&#+]*', 'gi'));
    if (m) for (const url of m) if (!pages.includes(url)) pages.push(url);
  }
  return pages;
}

function extractCompetitiveRanking(response: string, allDomains: string[], searchTerms: string[]) {
  const rankings: { domain: string; rank: number }[] = [];
  const lower = response.toLowerCase();
  for (const term of searchTerms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1) {
      let md = '';
      for (const d of allDomains) {
        if (normalize(d) === normalize(term) || normalize(d.split('.')[0]) === normalize(term)) { md = d; break; }
      }
      if (md) rankings.push({ domain: md, rank: idx });
    }
  }
  rankings.sort((a, b) => a.rank - b.rank);
  return rankings.map((r, i) => ({ ...r, rank: i + 1 }));
}

router.post('/prompt', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, activeWorkspaceId: true },
    });
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    let workspace;
    if (user.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId: user.id },
      });
    }
    if (!workspace) {
      workspace = await prisma.workspace.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      });
    }
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const { promptId } = req.body;
    if (!promptId) {
      res.status(400).json({ error: 'Missing promptId' });
      return;
    }

    // Fetch the prompt
    const prompt = await prisma.prompt.findUnique({ where: { id: promptId } });
    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }

    const domain = workspace.domain;
    const allDomains = [domain];

    // Get competitors from workspace
    const competitors = await prisma.competitor.findMany({
      where: { workspaceId: workspace.id },
      select: { domain: true },
    });
    for (const c of competitors) {
      allDomains.push(c.domain);
    }

    const searchTerms = getBrandNames(allDomains);
    const query = prompt.query;
    const funnelStage = detectFunnelStage(query);

    // Run against all LLMs in parallel
    const results = await Promise.all(
      LLMS.map(async (llm) => {
        const response = await runLLM(query, llm.type);
        if (response.startsWith('ERROR:')) {
          return { llm: llm.name, response: '', mentions: [] as { term: string; snippet: string; position: string; pages: string[] }[], error: response, rankings: [] as { domain: string; rank: number }[] };
        }
        const mentions = checkMentions(response, searchTerms, allDomains);
        const rankings = extractCompetitiveRanking(response, allDomains, searchTerms);
        return { llm: llm.name, response, mentions, rankings, error: null as string | null };
      })
    );

    // Save mentions to DB
    let totalMentions = 0;
    let totalCitations = 0;
    const positions: number[] = [];
    const competitorSet = new Set<string>();

    for (const r of results) {
      if (!r.mentions) continue;
      for (const m of r.mentions) {
        const mentionDomain = allDomains.find(d =>
          normalize(d) === normalize(m.term) || normalize(d.split('.')[0]) === normalize(m.term)
        ) || m.term;

        const sentiment = analyzeSentiment(m.snippet);
        const usageType = analyzeUsedVsCited(m.snippet, domain);
        const rank = r.rankings?.find((rk: { domain: string }) => normalize(rk.domain) === normalize(mentionDomain))?.rank;

        await prisma.mention.create({
          data: {
            scanReportId: prompt.scanReportId,
            llm: r.llm,
            keyword: prompt.keyword === 'User prompt' ? detectTopic(query) : (prompt.keyword || 'User prompt'),
            query: query,
            domain: mentionDomain,
            snippet: m.snippet.substring(0, 2000),
            position: m.position,
            sentiment,
            usageType,
            rank: rank || null,
            funnelStage,
            sourceDomains: JSON.stringify(allDomains),
            found: true,
            pages: JSON.stringify(m.pages),
          },
        });

        // Track stats for the primary domain
        if (normalize(mentionDomain) === normalize(domain) || normalize(mentionDomain) === normalize(domain.split('.')[0])) {
          totalMentions++;
          if (usageType === 'cited' || usageType === 'used') totalCitations++;
          if (rank) positions.push(rank);
        } else {
          competitorSet.add(mentionDomain);
        }
      }

      // Also save "not found" if primary domain was NOT mentioned
      const domainFound = r.mentions.some(m => {
        const md = allDomains.find(d => normalize(d) === normalize(m.term) || normalize(d.split('.')[0]) === normalize(m.term)) || m.term;
        return normalize(md) === normalize(domain) || normalize(md) === normalize(domain.split('.')[0]);
      });
      if (!domainFound) {
        await prisma.mention.create({
          data: {
            scanReportId: prompt.scanReportId,
            llm: r.llm,
            keyword: prompt.keyword === 'User prompt' ? detectTopic(query) : (prompt.keyword || 'User prompt'),
            query: query,
            domain: domain,
            snippet: null,
            position: null,
            sentiment: null,
            usageType: null,
            rank: null,
            funnelStage,
            sourceDomains: JSON.stringify(allDomains),
            found: false,
            pages: null,
          },
        });
      }
    }

    // Update the prompt with results
    const avgPos = positions.length > 0
      ? positions.reduce((a, b) => a + b, 0) / positions.length
      : null;

    // Include own domain first if mentioned, then competitor brands
    const allBrands: string[] = [];
    if (totalMentions > 0) allBrands.push(domain);
    for (const c of competitorSet) allBrands.push(c);

    await prisma.prompt.update({
      where: { id: promptId },
      data: {
        mentionCount: totalMentions,
        citationCount: totalCitations,
        avgPosition: avgPos,
        funnelStage,
        competitors: JSON.stringify(allBrands),
        ...(prompt.keyword === 'User prompt' ? { keyword: detectTopic(query) } : {}),
      },
    });

    res.json({
      success: true,
      promptId,
      mentionCount: totalMentions,
      citationCount: totalCitations,
      avgPosition: avgPos,
      llmResults: results.map(r => ({
        llm: r.llm,
        mentionsFound: r.mentions?.length || 0,
        error: r.error || null,
      })),
    });
  } catch (error: any) {
    console.error('[scan/prompt]', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
