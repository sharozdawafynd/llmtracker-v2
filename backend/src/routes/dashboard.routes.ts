import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';

const router = Router();

// ── Helper: filter out malformed queries (JSON fragments, code snippets) ──
function isValidQuery(q: string): boolean {
  if (!q || typeof q !== 'string') return false;
  const trimmed = q.trim();
  if (trimmed.length < 5 || trimmed.length > 500) return false;
  if (/^[\[{"]/.test(trimmed)) return false;
  if ((trimmed.match(/[{}\[\]":\\\/]/g) || []).length > 3) return false;
  if (/^["']?\w+["']?\s*[:=]\s*/.test(trimmed) && trimmed.length < 50) return false;
  return true;
}

// ── Helper: resolve active workspace for a user ──
async function getActiveWorkspaceBasic(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeWorkspaceId: true, id: true },
  });
  if (!user) return null;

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
  return workspace;
}

async function getActiveWorkspaceWithCompetitors(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeWorkspaceId: true, id: true },
  });
  if (!user) return null;

  let workspace;
  if (user.activeWorkspaceId) {
    workspace = await prisma.workspace.findFirst({
      where: { id: user.activeWorkspaceId, userId: user.id },
      include: { competitors: true },
    });
  }
  if (!workspace) {
    workspace = await prisma.workspace.findFirst({
      where: { userId: user.id },
      include: { competitors: true },
      orderBy: { createdAt: 'desc' },
    });
  }
  return workspace;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. GET /api/dashboard/visibility
// ─────────────────────────────────────────────────────────────────────────────
router.get('/visibility', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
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
      res.json({ reports: [] });
      return;
    }

    const reports = await prisma.scanReport.findMany({
      where: { workspaceId: workspace.id, status: 'completed' },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        visibilityScore: true,
        presenceRate: true,
        shareOfVoice: true,
        avgRank: true,
        totalMentions: true,
        totalQueries: true,
        reportJson: true,
        createdAt: true,
      },
    });

    res.json({ reports, workspace });
  } catch (error) {
    console.error('Dashboard visibility error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. GET /api/dashboard/mentions
// ─────────────────────────────────────────────────────────────────────────────
router.get('/mentions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    let workspace;
    if (user.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId: user.id },
        include: { competitors: true },
      });
    }
    if (!workspace) {
      workspace = await prisma.workspace.findFirst({
        where: { userId: user.id },
        include: { competitors: true },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!workspace) {
      res.json({ mentions: [], prompts: [], summary: null });
      return;
    }

    const primaryDomain = workspace.domain.toLowerCase().replace(/^www\./, '');

    // Get last 5 completed scans for trend data
    const recentReports = await prisma.scanReport.findMany({
      where: { workspaceId: workspace.id, status: 'completed' },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        totalMentions: true,
        createdAt: true,
      },
    });

    if (recentReports.length === 0) {
      res.json({
        summary: null,
        trend: [],
        positionDistribution: [],
        prompts: [],
        scanDate: null,
        domain: workspace.domain,
      });
      return;
    }

    const latestReport = recentReports[0];
    const prevReport = recentReports.length > 1 ? recentReports[1] : null;

    // Get all mentions for latest report
    const filter = req.query.filter as string | undefined;
    const where: any = { scanReportId: latestReport.id };
    if (filter === 'citations') where.usageType = 'cited';
    if (filter === 'gaps') where.found = false;

    const mentions = await prisma.mention.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Also get ALL mentions (unfiltered) for stats when filter is applied
    const allMentions = filter
      ? await prisma.mention.findMany({
          where: { scanReportId: latestReport.id },
        })
      : mentions;

    // === KPI Summary ===
    const foundMentions = allMentions.filter((m) => m.found);
    const totalMentions = foundMentions.length;
    const citations = allMentions.filter((m) => m.usageType === 'cited').length;
    const positions = foundMentions.filter((m) => m.rank).map((m) => m.rank!);
    const avgPosition =
      positions.length > 0
        ? Math.round((positions.reduce((a, b) => a + b, 0) / positions.length) * 10) / 10
        : null;

    // Best platform (LLM with most found mentions)
    const llmCounts: Record<string, number> = {};
    for (const m of foundMentions) {
      llmCounts[m.llm] = (llmCounts[m.llm] || 0) + 1;
    }
    const bestPlatform =
      Object.entries(llmCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    // Previous scan stats for diff
    let prevTotalMentions: number | null = null;
    let prevCitations: number | null = null;
    if (prevReport) {
      const prevMentions = await prisma.mention.findMany({
        where: { scanReportId: prevReport.id },
        select: { found: true, usageType: true },
      });
      prevTotalMentions = prevMentions.filter((m) => m.found).length;
      prevCitations = prevMentions.filter((m) => m.usageType === 'cited').length;
    }

    // === Trend Data (last 5 scans) ===
    const trend = [];
    for (const report of recentReports.reverse()) {
      const reportMentions =
        report.id === latestReport.id
          ? allMentions
          : await prisma.mention.findMany({
              where: { scanReportId: report.id },
              select: { found: true, usageType: true },
            });

      trend.push({
        date: new Date(report.createdAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        }),
        mentions: reportMentions.filter((m) => m.found).length,
        citations: reportMentions.filter((m) => m.usageType === 'cited').length,
      });
    }

    // === Position Distribution (heatmap data) ===
    const allDomains = [workspace.domain, ...workspace.competitors.map((c) => c.domain)];
    const positionDistribution = allDomains
      .map((domain) => {
        const domClean = domain.toLowerCase().replace(/^www\./, '');
        const domMentions = allMentions.filter((m) => {
          const mDom = m.domain.toLowerCase().replace(/^www\./, '');
          return (
            mDom === domClean ||
            mDom.endsWith('.' + domClean) ||
            domClean.endsWith('.' + mDom)
          );
        });

        const posCounts: Record<string, number> = {
          '1': 0,
          '2': 0,
          '3': 0,
          '4': 0,
          '5': 0,
          '5+': 0,
        };
        for (const m of domMentions) {
          if (!m.rank || !m.found) continue;
          if (m.rank <= 5) {
            posCounts[String(m.rank)]++;
          } else {
            posCounts['5+']++;
          }
        }

        return {
          domain,
          isPrimary: domClean === primaryDomain,
          totalMentions: domMentions.filter((m) => m.found).length,
          positions: posCounts,
        };
      })
      .sort((a, b) => b.totalMentions - a.totalMentions);

    // === Grouped Prompts (table data) ===
    const promptMap = new Map<
      string,
      {
        query: string;
        keyword: string;
        llms: Set<string>;
        mentionCount: number;
        citationCount: number;
        positions: number[];
        competitors: Set<string>;
        mentions: any[];
      }
    >();

    for (const m of mentions) {
      if (!isValidQuery(m.query)) continue;
      const key = m.query;
      if (!promptMap.has(key)) {
        promptMap.set(key, {
          query: m.query,
          keyword: m.keyword,
          llms: new Set(),
          mentionCount: 0,
          citationCount: 0,
          positions: [],
          competitors: new Set(),
          mentions: [],
        });
      }
      const entry = promptMap.get(key)!;
      entry.llms.add(m.llm);
      if (m.found) entry.mentionCount++;
      if (m.usageType === 'cited') entry.citationCount++;
      if (m.rank) entry.positions.push(m.rank);

      const mDom = m.domain.toLowerCase().replace(/^www\./, '');
      if (mDom !== primaryDomain) {
        entry.competitors.add(m.domain);
      }

      entry.mentions.push({
        id: m.id,
        llm: m.llm,
        domain: m.domain,
        snippet: m.snippet,
        position: m.position,
        sentiment: m.sentiment,
        usageType: m.usageType,
        rank: m.rank,
        found: m.found,
      });
    }

    const prompts = Array.from(promptMap.values())
      .map((entry) => ({
        query: entry.query,
        keyword: entry.keyword,
        llms: [...entry.llms],
        mentionCount: entry.mentionCount,
        citationCount: entry.citationCount,
        avgPosition:
          entry.positions.length > 0
            ? Math.round(
                (entry.positions.reduce((a, b) => a + b, 0) / entry.positions.length) * 10
              ) / 10
            : null,
        competitors: [...entry.competitors],
        mentions: entry.mentions,
      }))
      .sort((a, b) => b.mentionCount - a.mentionCount);

    res.json({
      summary: {
        totalMentions,
        avgPosition,
        citations,
        bestPlatform,
        prevTotalMentions,
        prevCitations,
        llmBreakdown: llmCounts,
      },
      trend,
      positionDistribution,
      prompts,
      scanDate: latestReport.createdAt,
      domain: workspace.domain,
    });
  } catch (error) {
    console.error('Dashboard mentions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. GET /api/dashboard/prompts
// ─────────────────────────────────────────────────────────────────────────────
router.get('/prompts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspace = await getActiveWorkspaceBasic(userId);
    if (!workspace) {
      res.json({ prompts: [], summary: null });
      return;
    }

    // Get latest completed scan report
    const latestReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'completed' },
      orderBy: { createdAt: 'desc' },
    });

    // Get custom (user-created) scan report
    const customReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'custom' },
    });

    // Collect prompts from both sources
    const scanPrompts = latestReport
      ? await prisma.prompt.findMany({
          where: { scanReportId: latestReport.id },
          orderBy: { mentionCount: 'desc' },
        })
      : [];

    const userPrompts = customReport
      ? await prisma.prompt.findMany({
          where: { scanReportId: customReport.id },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    // Merge: user-created prompts FIRST, then scan prompts (skip duplicates)
    const userQuerySet = new Set(userPrompts.map((p) => p.query.toLowerCase()));
    const allRaw = [
      ...userPrompts,
      ...scanPrompts.filter(
        (p) => isValidQuery(p.query) && !userQuerySet.has(p.query.toLowerCase())
      ),
    ];

    // Parse and enrich
    const maxMentions = allRaw.reduce((max, p) => Math.max(max, p.mentionCount), 1);

    const prompts = allRaw.map((p) => {
      const competitors: string[] = p.competitors ? JSON.parse(p.competitors) : [];
      const mentionRate =
        p.mentionCount > 0 ? Math.round((p.citationCount / p.mentionCount) * 100) : 0;
      const score = maxMentions > 0 ? Math.round((p.mentionCount / maxMentions) * 100) : 0;
      const isUserCreated = customReport ? p.scanReportId === customReport.id : false;

      return {
        id: p.id,
        keyword: p.keyword,
        query: p.query,
        funnelStage: p.funnelStage,
        mentionCount: p.mentionCount,
        citationCount: p.citationCount,
        avgPosition: p.avgPosition,
        competitors,
        mentionRate,
        score,
        isUserCreated,
      };
    });

    // Summary
    const funnelDistribution: Record<string, number> = {
      awareness: 0,
      consideration: 0,
      decision: 0,
    };
    let totalCitations = 0;
    let totalMentions = 0;

    for (const p of allRaw) {
      const stage = p.funnelStage || 'consideration';
      if (stage in funnelDistribution) {
        funnelDistribution[stage]++;
      }
      totalCitations += p.citationCount;
      totalMentions += p.mentionCount;
    }

    const summary = {
      total: allRaw.length,
      funnelDistribution,
      avgMentionRate:
        totalMentions > 0 ? Math.round((totalCitations / totalMentions) * 100) : 0,
    };

    // Check if GSC is connected for this workspace
    const gscIntegration = await prisma.integration.findFirst({
      where: { workspaceId: workspace.id, type: 'gsc' },
      select: { id: true },
    });

    res.json({
      prompts,
      summary,
      domain: workspace.domain,
      scanDate: latestReport?.createdAt || null,
      gscConnected: !!gscIntegration,
    });
  } catch (error) {
    console.error('Dashboard prompts GET error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3b. POST /api/dashboard/prompts — Create user prompt(s)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/prompts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspace = await getActiveWorkspaceBasic(userId);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const { prompts: promptTexts } = req.body as { prompts: string[] };

    if (!promptTexts || !Array.isArray(promptTexts) || promptTexts.length === 0) {
      res.status(400).json({ error: 'Provide an array of prompt texts' });
      return;
    }

    // Get or create the "custom" scan report for this workspace
    let customReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'custom' },
    });

    if (!customReport) {
      customReport = await prisma.scanReport.create({
        data: {
          workspaceId: workspace.id,
          status: 'custom',
        },
      });
    }

    // Check for existing prompts to avoid duplicates
    const existing = await prisma.prompt.findMany({
      where: { scanReportId: customReport.id },
      select: { query: true },
    });
    const existingSet = new Set(existing.map((e) => e.query.toLowerCase()));

    // Also check scan prompts
    const latestReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'completed' },
      orderBy: { createdAt: 'desc' },
    });
    if (latestReport) {
      const scanPrompts = await prisma.prompt.findMany({
        where: { scanReportId: latestReport.id },
        select: { query: true },
      });
      for (const sp of scanPrompts) {
        existingSet.add(sp.query.toLowerCase());
      }
    }

    const created = [];
    for (const text of promptTexts) {
      const trimmed = text.trim();
      if (!trimmed || existingSet.has(trimmed.toLowerCase())) continue;

      const prompt = await prisma.prompt.create({
        data: {
          scanReportId: customReport.id,
          keyword: 'User prompt',
          query: trimmed,
          funnelStage: 'consideration',
          mentionCount: 0,
          citationCount: 0,
        },
      });
      created.push(prompt);
      existingSet.add(trimmed.toLowerCase());
    }

    res.json({ created: created.length, total: existing.length + created.length });
  } catch (error) {
    console.error('Dashboard prompts POST error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3c. DELETE /api/dashboard/prompts — Remove a user-created prompt
// ─────────────────────────────────────────────────────────────────────────────
router.delete('/prompts', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspace = await getActiveWorkspaceBasic(userId);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const { id } = req.body;
    if (!id) {
      res.status(400).json({ error: 'Missing prompt id' });
      return;
    }

    // Only allow deleting from custom report
    const customReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'custom' },
    });

    if (!customReport) {
      res.status(404).json({ error: 'No custom prompts' });
      return;
    }

    const prompt = await prisma.prompt.findFirst({
      where: { id, scanReportId: customReport.id },
    });

    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found or cannot be deleted' });
      return;
    }

    await prisma.prompt.delete({ where: { id } });

    res.json({ deleted: true });
  } catch (error) {
    console.error('Dashboard prompts DELETE error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. GET /api/dashboard/prompts/detail?id=x
// ─────────────────────────────────────────────────────────────────────────────
router.get('/prompts/detail', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });
    if (!user) {
      res.status(404).json({ error: 'No user' });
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

    const promptId = req.query.id as string | undefined;
    if (!promptId) {
      res.status(400).json({ error: 'Missing id' });
      return;
    }

    const prompt = await prisma.prompt.findUnique({ where: { id: promptId } });
    if (!prompt) {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const mentions = await prisma.mention.findMany({
      where: {
        query: prompt.query,
        scanReportId: prompt.scanReportId,
      },
      orderBy: { createdAt: 'desc' },
    });

    const platformMap: Record<
      string,
      { mentions: number; citations: number; position: number[] }
    > = {};
    const brandMap: Record<
      string,
      { mentions: number; sources: number; positions: number[] }
    > = {};

    for (const m of mentions) {
      const llm = m.llm || 'Unknown';
      if (!platformMap[llm])
        platformMap[llm] = { mentions: 0, citations: 0, position: [] };
      platformMap[llm].mentions++;
      if (m.usageType === 'cited') platformMap[llm].citations++;
      if (m.rank) platformMap[llm].position.push(m.rank);

      const domain = m.domain || 'unknown';
      if (!brandMap[domain])
        brandMap[domain] = { mentions: 0, sources: 0, positions: [] };
      brandMap[domain].mentions++;
      if (m.usageType === 'cited') brandMap[domain].sources++;
      if (m.rank) brandMap[domain].positions.push(m.rank);
    }

    const platforms = Object.entries(platformMap)
      .map(([name, data]) => ({
        name,
        mentions: data.mentions,
        citations: data.citations,
        avgPosition:
          data.position.length > 0
            ? +(
                data.position.reduce((a, b) => a + b, 0) / data.position.length
              ).toFixed(1)
            : null,
        presence:
          mentions.length > 0
            ? +((data.mentions / mentions.length) * 100).toFixed(1)
            : 0,
      }))
      .sort((a, b) => b.mentions - a.mentions);

    const brands = Object.entries(brandMap)
      .map(([domain, data]) => ({
        domain,
        mentions: data.mentions,
        sources: data.sources,
        avgPosition:
          data.positions.length > 0
            ? +(
                data.positions.reduce((a, b) => a + b, 0) / data.positions.length
              ).toFixed(1)
            : null,
        visibility:
          mentions.length > 0
            ? +((data.mentions / mentions.length) * 100).toFixed(1)
            : 0,
      }))
      .sort((a, b) => b.mentions - a.mentions);

    const responses = mentions
      .filter((m) => m.snippet)
      .map((m) => ({
        id: m.id,
        llm: m.llm,
        query: m.query,
        domain: m.domain,
        snippet: m.snippet,
        position: m.position,
        sentiment: m.sentiment,
        rank: m.rank,
        createdAt: m.createdAt,
        pages: m.pages ? JSON.parse(m.pages) : [],
      }));

    res.json({
      prompt: {
        id: prompt.id,
        keyword: prompt.keyword,
        query: prompt.query,
        funnelStage: prompt.funnelStage,
        mentionCount: prompt.mentionCount,
        citationCount: prompt.citationCount,
        avgPosition: prompt.avgPosition,
      },
      totalMentions: mentions.length,
      totalSources: mentions.filter((m) => m.usageType === 'cited').length,
      platforms,
      brands,
      responses,
    });
  } catch (error) {
    console.error('Dashboard prompts detail error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. GET /api/dashboard/research
// ─────────────────────────────────────────────────────────────────────────────
router.get('/research', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspace = await getActiveWorkspaceWithCompetitors(userId);
    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    const latestReport = await prisma.scanReport.findFirst({
      where: { workspaceId: workspace.id, status: 'completed' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        reportJson: true,
        visibilityScore: true,
        presenceRate: true,
        shareOfVoice: true,
        totalMentions: true,
        totalQueries: true,
        createdAt: true,
      },
    });

    if (!latestReport || !latestReport.reportJson) {
      res.json({
        domain: workspace.domain,
        competitors: workspace.competitors.map((c) => c.domain),
        scanDate: null,
        summary: null,
        gaps: [],
        competitorWins: [],
        yourWins: [],
        headToHead: [],
        recommendations: [],
        platformBreakdown: [],
      });
      return;
    }

    const report: any = JSON.parse(latestReport.reportJson);
    const myDomain = workspace.domain;
    const competitorDomains = workspace.competitors.map((c) => c.domain);

    // --- Domain scores ---
    const domainScores: Record<string, any> = report.domain_scores || {};
    const myScore = domainScores[myDomain] || {};
    const mentions: any[] = report.mentions || [];

    // Filter mentions to only valid queries
    const validMentions = mentions.filter((m) => isValidQuery(m.query));

    // --- GAPS: queries where competitors appear but we don't ---
    const myGaps: any[] = report.gaps?.[myDomain] || [];

    // Also infer gaps: find queries where competitors are mentioned but we're not
    const queryMentions: Record<string, { ours: boolean; competitors: string[] }> = {};
    for (const m of validMentions) {
      const q = m.query;
      if (!queryMentions[q]) queryMentions[q] = { ours: false, competitors: [] };
      if (m.domain?.toLowerCase() === myDomain.toLowerCase()) {
        queryMentions[q].ours = true;
      } else if (
        competitorDomains.some((c) => c.toLowerCase() === m.domain?.toLowerCase())
      ) {
        if (!queryMentions[q].competitors.includes(m.domain)) {
          queryMentions[q].competitors.push(m.domain);
        }
      }
    }

    const inferredGaps = Object.entries(queryMentions)
      .filter(([_, v]) => !v.ours && v.competitors.length > 0)
      .map(([query, v]) => ({
        query,
        competitors_mentioned: v.competitors,
        funnel_stage:
          validMentions.find((m) => m.query === query)?.funnel_stage || 'consideration',
        keyword: validMentions.find((m) => m.query === query)?.keyword || '',
        priority: v.competitors.length >= 2 ? 'high' : 'medium',
      }));

    // Combine explicit gaps and inferred gaps (deduplicate by query), filter invalid queries
    const validMyGaps = myGaps.filter((g: any) => isValidQuery(g.query));
    const gapQueries = new Set(validMyGaps.map((g: any) => g.query));
    const allGaps = [
      ...validMyGaps.map((g: any) => ({
        query: g.query,
        keyword: g.keyword,
        funnel_stage: g.funnel_stage,
        competitors_mentioned: g.competitors_mentioned || [],
        priority: (g.competitors_mentioned || []).length >= 2 ? 'high' : 'medium',
      })),
      ...inferredGaps.filter((g) => !gapQueries.has(g.query)),
    ];

    // --- Competitive Rankings: where competitors beat us ---
    const rankings: any[] = (report.competitive_rankings || []).filter((r: any) =>
      isValidQuery(r.query)
    );
    const competitorWins: any[] = [];
    const yourWins: any[] = [];

    for (const r of rankings) {
      const sorted = (r.ranking || []).sort((a: any, b: any) => a.rank - b.rank);
      const myRanking = sorted.find(
        (x: any) => x.domain?.toLowerCase() === myDomain.toLowerCase()
      );
      const competitorRankings = sorted.filter((x: any) =>
        competitorDomains.some((c) => c.toLowerCase() === x.domain?.toLowerCase())
      );

      if (myRanking && competitorRankings.length > 0) {
        const bestCompetitor = competitorRankings[0];
        if (bestCompetitor.rank < myRanking.rank) {
          competitorWins.push({
            query: r.query,
            llm: r.llm,
            funnel: r.funnel,
            yourRank: myRanking.rank,
            yourPosition: myRanking.position,
            competitorDomain: bestCompetitor.domain,
            competitorRank: bestCompetitor.rank,
            competitorPosition: bestCompetitor.position,
          });
        } else {
          yourWins.push({
            query: r.query,
            llm: r.llm,
            funnel: r.funnel,
            yourRank: myRanking.rank,
            competitorDomain: bestCompetitor.domain,
            competitorRank: bestCompetitor.rank,
          });
        }
      } else if (myRanking && competitorRankings.length === 0) {
        yourWins.push({
          query: r.query,
          llm: r.llm,
          funnel: r.funnel,
          yourRank: myRanking.rank,
          competitorDomain: null,
          competitorRank: null,
        });
      }
    }

    // --- Head-to-Head comparison ---
    const headToHead = competitorDomains.map((compDomain) => {
      const compScore = domainScores[compDomain] || {};
      return {
        domain: compDomain,
        you: {
          visibilityScore: myScore.visibility_score || 0,
          mentions: myScore.total_mentions || 0,
          avgRank: myScore.average_rank,
          sentiment: myScore.sentiment || { positive: 0, neutral: 0, negative: 0 },
          shareOfVoice: myScore.share_of_voice || 0,
          presenceRate: myScore.presence_rate || 0,
          perLlm: myScore.per_llm || {},
        },
        competitor: {
          visibilityScore: compScore.visibility_score || 0,
          mentions: compScore.total_mentions || 0,
          avgRank: compScore.average_rank,
          sentiment: compScore.sentiment || { positive: 0, neutral: 0, negative: 0 },
          shareOfVoice: compScore.share_of_voice || 0,
          presenceRate: compScore.presence_rate || 0,
          perLlm: compScore.per_llm || {},
        },
      };
    });

    // --- Platform breakdown ---
    const llms: string[] = report.llms_checked || [];
    const platformBreakdown = llms.map((llm) => {
      const myLlmMentions = myScore.per_llm?.[llm] || 0;
      const competitorMentions: Record<string, number> = {};
      for (const c of competitorDomains) {
        competitorMentions[c] = domainScores[c]?.per_llm?.[llm] || 0;
      }
      return {
        platform: llm,
        yourMentions: myLlmMentions,
        competitorMentions,
      };
    });

    // --- AI Recommendations ---
    const recommendations: {
      type: string;
      title: string;
      description: string;
      priority: string;
    }[] = [];

    // Gaps recommendations
    if (allGaps.length > 0) {
      const topGaps = allGaps.slice(0, 3);
      for (const gap of topGaps) {
        recommendations.push({
          type: 'content',
          title: `Create content for: "${gap.keyword || gap.query}"`,
          description: `${gap.competitors_mentioned.length} competitor(s) are mentioned for this query but you are not. Create optimized content targeting this topic.`,
          priority: gap.priority,
        });
      }
    }

    // Ranking improvement recommendations
    for (const win of competitorWins.slice(0, 3)) {
      recommendations.push({
        type: 'improve',
        title: `Improve ranking for: "${win.query.slice(0, 80)}"`,
        description: `${win.competitorDomain} ranks #${win.competitorRank} while you rank #${win.yourRank}. Enhance your content to improve AI visibility.`,
        priority: 'medium',
      });
    }

    // Sentiment-based
    const negSentiment = myScore.sentiment?.negative || 0;
    if (negSentiment > 0) {
      recommendations.push({
        type: 'sentiment',
        title: 'Address negative sentiment',
        description: `AI engines describe you negatively in ${negSentiment} response(s). Review and address potential issues in your online presence.`,
        priority: 'high',
      });
    }

    // Citation recommendations
    if (myScore.usage?.cited === 0 && myScore.total_mentions > 0) {
      recommendations.push({
        type: 'citation',
        title: 'Get cited by AI engines',
        description: `You are mentioned ${myScore.total_mentions} time(s) but never cited with a direct link. Improve your content authority to earn citations.`,
        priority: 'medium',
      });
    }

    // Platform coverage
    for (const p of platformBreakdown) {
      if (p.yourMentions === 0) {
        const competitorsOnPlatform = Object.entries(p.competitorMentions).filter(
          ([_, v]) => v > 0
        );
        if (competitorsOnPlatform.length > 0) {
          recommendations.push({
            type: 'platform',
            title: `Improve visibility on ${p.platform}`,
            description: `You have 0 mentions on ${p.platform} while ${competitorsOnPlatform.length} competitor(s) are mentioned.`,
            priority: 'medium',
          });
        }
      }
    }

    // Summary stats
    const totalCompetitorMentions = competitorDomains.reduce(
      (sum, c) => sum + (domainScores[c]?.total_mentions || 0),
      0
    );
    const totalGaps = allGaps.length;
    const winRate =
      rankings.length > 0 ? Math.round((yourWins.length / rankings.length) * 100) : 0;
    const sentimentScore =
      myScore.total_mentions > 0
        ? Math.round(
            ((myScore.sentiment?.positive || 0) / myScore.total_mentions) * 100
          )
        : 0;

    const summary = {
      visibilityScore: myScore.visibility_score || 0,
      totalMentions: myScore.total_mentions || 0,
      totalGaps,
      winRate,
      sentimentScore,
      totalCompetitorMentions,
      presenceRate: myScore.presence_rate || 0,
      shareOfVoice: myScore.share_of_voice || 0,
    };

    res.json({
      domain: myDomain,
      competitors: competitorDomains,
      scanDate: latestReport.createdAt,
      summary,
      gaps: allGaps,
      competitorWins,
      yourWins,
      headToHead,
      recommendations,
      platformBreakdown,
      llms,
    });
  } catch (error) {
    console.error('Dashboard research error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. GET /api/dashboard/ai-overviews
// ─────────────────────────────────────────────────────────────────────────────
router.get('/ai-overviews', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Get active workspace
    let workspace;
    if (user.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId: user.id },
        include: { competitors: true },
      });
    }
    if (!workspace) {
      workspace = await prisma.workspace.findFirst({
        where: { userId: user.id },
        include: { competitors: true },
        orderBy: { createdAt: 'asc' },
      });
    }

    if (!workspace) {
      res.status(404).json({ error: 'No workspace' });
      return;
    }

    // Get the latest completed scan report with AI overviews
    const latestReport = await prisma.scanReport.findFirst({
      where: {
        workspaceId: workspace.id,
        status: 'completed',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        aiOverviews: true,
      },
    });

    if (!latestReport || !latestReport.aiOverviews.length) {
      res.json({
        hasData: false,
        summary: null,
        keywords: [],
        scanDate: latestReport?.createdAt || null,
      });
      return;
    }

    const aiOverviews = latestReport.aiOverviews;
    const primaryDomain = workspace.domain.toLowerCase().replace(/^www\./, '');
    const competitorDomains = workspace.competitors.map((c) =>
      c.domain.toLowerCase().replace(/^www\./, '')
    );

    // Calculate stats
    const totalKeywords = aiOverviews.length;
    const withAio = aiOverviews.filter((a) => a.hasAiOverview);
    const aioRate =
      totalKeywords > 0 ? Math.round((withAio.length / totalKeywords) * 100) : 0;

    // Count domain presence
    let primaryCited = 0;
    const competitorCounts: Record<string, number> = {};
    for (const comp of competitorDomains) {
      competitorCounts[comp] = 0;
    }

    for (const aio of withAio) {
      const presence = aio.domainPresence ? JSON.parse(aio.domainPresence) : {};
      const cited = aio.citedDomains ? JSON.parse(aio.citedDomains) : [];

      // Check primary domain
      const isPrimaryCited =
        presence[workspace.domain] === true ||
        cited.some((d: string) => {
          const clean = d.toLowerCase().replace(/^www\./, '');
          return clean === primaryDomain || clean.endsWith('.' + primaryDomain);
        });
      if (isPrimaryCited) primaryCited++;

      // Check competitors
      for (const comp of competitorDomains) {
        const isCompCited = cited.some((d: string) => {
          const clean = d.toLowerCase().replace(/^www\./, '');
          return clean === comp || clean.endsWith('.' + comp);
        });
        if (isCompCited) {
          competitorCounts[comp] = (competitorCounts[comp] || 0) + 1;
        }
      }
    }

    const primaryPresenceRate =
      withAio.length > 0 ? Math.round((primaryCited / withAio.length) * 100) : 0;

    // Build keyword-level data
    const keywords = aiOverviews.map((aio) => {
      const cited = aio.citedDomains ? JSON.parse(aio.citedDomains) : [];
      const presence = aio.domainPresence ? JSON.parse(aio.domainPresence) : {};

      return {
        keyword: aio.keyword,
        hasAiOverview: aio.hasAiOverview,
        snippet: aio.snippet,
        citedDomains: cited,
        primaryCited:
          presence[workspace.domain] === true ||
          cited.some((d: string) => {
            const clean = d.toLowerCase().replace(/^www\./, '');
            return clean === primaryDomain || clean.endsWith('.' + primaryDomain);
          }),
      };
    });

    // Build competitor comparison
    const competitorComparison = Object.entries(competitorCounts)
      .map(([domain, count]) => ({
        domain,
        citedCount: count,
        totalAio: withAio.length,
        rate: withAio.length > 0 ? Math.round((count / withAio.length) * 100) : 0,
      }))
      .sort((a, b) => b.citedCount - a.citedCount);

    res.json({
      hasData: true,
      scanDate: latestReport.createdAt,
      summary: {
        totalKeywords,
        keywordsWithAio: withAio.length,
        aioRate,
        primaryDomain: workspace.domain,
        primaryCited,
        primaryPresenceRate,
      },
      keywords,
      competitorComparison,
    });
  } catch (error) {
    console.error('Dashboard ai-overviews error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
