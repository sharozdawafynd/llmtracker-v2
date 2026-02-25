import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';
import { runQuickAio, getAioScanProgress } from '../services/quick-aio.service';
import { getActiveWorkspace } from '../services/workspace.service';
import { getValidAccessToken } from '../services/google-api.service';

const router = Router();

// POST /api/aio/scan — Start quick AIO scan
router.post('/scan', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }

    let workspace;
    if (user.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId },
      });
    }
    if (!workspace) {
      workspace = await prisma.workspace.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!workspace) { res.status(404).json({ error: 'No workspace' }); return; }

    // Check if already running
    const existing = getAioScanProgress(workspace.id);
    if (existing && existing.status === 'running') {
      res.json({
        status: 'running',
        progress: { completed: existing.completed, total: existing.total },
        scanReportId: existing.scanReportId,
      });
      return;
    }

    // Parse keywords from request body (optional — from GSC queries)
    let providedKeywords: string[] | undefined;
    try {
      if (req.body.keywords && Array.isArray(req.body.keywords) && req.body.keywords.length > 0) {
        providedKeywords = req.body.keywords
          .filter((k: any) => typeof k === 'string' && k.length > 2 && k.length < 200)
          .slice(0, 50);
      }
    } catch {}

    // Fire and forget
    runQuickAio(workspace.id, providedKeywords).catch((err) =>
      console.error('[aio/scan] Quick AIO scan failed:', err)
    );

    // Wait a tiny bit for progress to initialize
    await new Promise((r) => setTimeout(r, 200));

    const progress = getAioScanProgress(workspace.id);

    res.json({
      status: 'started',
      progress: { completed: 0, total: progress?.total || 0 },
      scanReportId: progress?.scanReportId || null,
    });
  } catch (error: any) {
    console.error('[aio/scan]', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/aio/scan — Get scan progress and results
router.get('/scan', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { activeWorkspaceId: true, id: true },
    });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }

    let workspace;
    if (user.activeWorkspaceId) {
      workspace = await prisma.workspace.findFirst({
        where: { id: user.activeWorkspaceId, userId },
        include: { competitors: true },
      });
    }
    if (!workspace) {
      workspace = await prisma.workspace.findFirst({
        where: { userId },
        include: { competitors: true },
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!workspace) { res.status(404).json({ error: 'No workspace' }); return; }

    const progress = getAioScanProgress(workspace.id);

    if (!progress) {
      res.json({
        status: 'idle',
        progress: { completed: 0, total: 0 },
        results: [],
      });
      return;
    }

    const aiOverviews = await prisma.aiOverview.findMany({
      where: { scanReportId: progress.scanReportId },
      orderBy: { createdAt: 'asc' },
    });

    const primaryDomain = workspace.domain.toLowerCase().replace(/^www\./, '');

    const results = aiOverviews.map((aio) => {
      const cited = aio.citedDomains ? JSON.parse(aio.citedDomains) : [];
      const presence = aio.domainPresence ? JSON.parse(aio.domainPresence) : {};

      return {
        keyword: aio.keyword,
        hasAiOverview: aio.hasAiOverview,
        snippet: aio.snippet,
        citedDomains: cited,
        primaryCited:
          presence[workspace!.domain] === true ||
          cited.some((d: string) => {
            const clean = d.toLowerCase().replace(/^www\./, '');
            return clean === primaryDomain || clean.endsWith('.' + primaryDomain);
          }),
      };
    });

    const withAio = results.filter((r) => r.hasAiOverview);
    const primaryCited = withAio.filter((r) => r.primaryCited).length;

    res.json({
      status: progress.status,
      progress: { completed: progress.completed, total: progress.total },
      summary: {
        totalChecked: results.length,
        keywordsWithAio: withAio.length,
        aioRate: results.length > 0 ? Math.round((withAio.length / results.length) * 100) : 0,
        primaryDomain: workspace.domain,
        primaryCited,
        primaryPresenceRate: withAio.length > 0 ? Math.round((primaryCited / withAio.length) * 100) : 0,
      },
      results,
    });
  } catch (error: any) {
    console.error('[aio/scan GET]', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/aio/queries — Fetch informational GSC queries for AIO scanning
const INFORMATIONAL_REGEX_STR =
  '^(who|what|where|when|why|how|can|is|are|best|top|vs|compare|list|benefits|steps|guide|how to)\\b';

router.get('/queries', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const workspace = await getActiveWorkspace(userId);
    if (!workspace) { res.status(404).json({ error: 'No workspace' }); return; }

    const integration = workspace.integrations.find((i) => i.type === 'gsc');
    if (!integration) {
      res.status(400).json({ error: 'GSC not connected', code: 'gsc_not_connected' });
      return;
    }

    const accessToken = await getValidAccessToken(integration.id);
    if (!accessToken) {
      res.status(401).json({ error: 'Token expired. Please reconnect GSC.', code: 'token_expired' });
      return;
    }

    let siteUrl: string | null = integration.siteUrl ?? null;
    if (!siteUrl) {
      res.status(400).json({ error: 'No GSC site configured. Visit Traffic page first.', code: 'no_site' });
      return;
    }

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 90);
    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    const gscRes = await fetch(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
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
          rowLimit: 50,
          dimensionFilterGroups: [
            {
              filters: [
                {
                  dimension: 'query',
                  operator: 'includingRegex',
                  expression: INFORMATIONAL_REGEX_STR,
                },
              ],
            },
          ],
        }),
      }
    );

    if (!gscRes.ok) {
      const err = await gscRes.text();
      console.error('[aio/queries] GSC API error:', err);
      res.status(500).json({ error: 'Failed to fetch GSC data' });
      return;
    }

    const data = await gscRes.json();
    const rows = data.rows || [];

    const queries = rows
      .map((row: any) => ({
        query: row.keys[0],
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: Math.round(row.ctr * 10000) / 100,
        position: Math.round(row.position * 10) / 10,
      }))
      .sort((a: any, b: any) => b.clicks - a.clicks);

    res.json({
      queries,
      siteUrl,
      totalQueries: queries.length,
      period: {
        start: formatDate(startDate),
        end: formatDate(endDate),
      },
    });
  } catch (error: any) {
    console.error('[aio/queries]', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
