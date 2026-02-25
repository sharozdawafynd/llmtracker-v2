import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';
import { triggerScan } from '../services/radar.service';
import { getActiveWorkspace } from '../services/workspace.service';

const router = Router();

// POST /api/workspace/create
router.post('/create', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const { domain, name, competitors } = req.body;
  if (!domain) {
    res.status(400).json({ error: 'domain required' });
    return;
  }

  const cleanDomain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const workspaceName = name || cleanDomain;

  const userWorkspaces = await prisma.workspace.findMany({
    where: { userId },
    select: { id: true, domain: true },
  });
  const existing = userWorkspaces.find(
    (w) => w.domain.toLowerCase() === cleanDomain.toLowerCase()
  );
  if (existing) {
    res.status(409).json({ error: 'A workspace for this domain already exists' });
    return;
  }

  const workspace = await prisma.workspace.create({
    data: {
      name: workspaceName,
      domain: cleanDomain,
      userId,
      competitors: {
        create: (competitors || [])
          .filter((c: string) => c.trim())
          .map((c: string) => ({
            domain: c.replace(/^https?:\/\//, '').replace(/\/$/, ''),
          })),
      },
    },
    include: { competitors: true },
  });

  await prisma.user.update({
    where: { id: userId },
    data: { activeWorkspaceId: workspace.id },
  });

  try {
    await triggerScan(
      workspace.id,
      workspace.domain,
      [],
      workspace.competitors.map((c) => c.domain)
    );
  } catch {}

  res.json({
    workspace: {
      id: workspace.id,
      name: workspace.name,
      domain: workspace.domain,
      faviconUrl: `https://www.google.com/s2/favicons?domain=${workspace.domain}&sz=64`,
    },
  });
});

// GET /api/workspace/list
router.get('/list', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      workspaces: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true, domain: true, createdAt: true },
      },
    },
  });

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const activeWorkspaceId = user.activeWorkspaceId || (user.workspaces[0]?.id ?? null);

  res.json({
    workspaces: user.workspaces.map((w) => ({
      ...w,
      faviconUrl: `https://www.google.com/s2/favicons?domain=${w.domain}&sz=64`,
    })),
    activeWorkspaceId,
  });
});

// POST /api/workspace/switch
router.post('/switch', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const { workspaceId } = req.body;
  if (!workspaceId) {
    res.status(400).json({ error: 'workspaceId required' });
    return;
  }

  const workspace = await prisma.workspace.findFirst({
    where: { id: workspaceId, userId },
  });
  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  await prisma.user.update({
    where: { id: userId },
    data: { activeWorkspaceId: workspaceId },
  });

  res.json({ ok: true, activeWorkspaceId: workspaceId });
});

// GET /api/workspace/check
router.get('/check', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { workspaces: { take: 1 } },
  });

  res.json({ hasWorkspace: (user?.workspaces?.length ?? 0) > 0 });
});

// GET /api/workspace/competitors
router.get('/competitors', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const workspace = await getActiveWorkspace(userId);
  if (!workspace) {
    res.json({ competitors: [] });
    return;
  }
  res.json({ competitors: workspace.competitors });
});

// POST /api/workspace/competitors
router.post('/competitors', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const { domain } = req.body;
  if (!domain?.trim()) {
    res.status(400).json({ error: 'Domain is required' });
    return;
  }

  const cleanDomain = domain.trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!cleanDomain.includes('.')) {
    res.status(400).json({ error: 'Please enter a domain like shopify.com, not a brand name' });
    return;
  }

  const workspace = await getActiveWorkspace(userId);
  if (!workspace) {
    res.status(404).json({ error: 'No workspace found' });
    return;
  }

  const exists = workspace.competitors.some(
    (c) => c.domain.toLowerCase() === cleanDomain.toLowerCase()
  );
  if (exists) {
    res.status(409).json({ error: 'Competitor already exists' });
    return;
  }

  if (workspace.competitors.length >= 10) {
    res.status(400).json({ error: 'Maximum 10 competitors allowed' });
    return;
  }

  const competitor = await prisma.competitor.create({
    data: { domain: cleanDomain, workspaceId: workspace.id },
  });

  res.json({ competitor });
});

// DELETE /api/workspace/competitors
router.delete('/competitors', requireAuth, async (req: AuthRequest, res: Response) => {
  const userId = req.userId!;
  const { id } = req.body;
  if (!id) {
    res.status(400).json({ error: 'Competitor ID is required' });
    return;
  }

  const workspace = await getActiveWorkspace(userId);
  if (!workspace) {
    res.status(404).json({ error: 'No workspace found' });
    return;
  }

  const competitor = workspace.competitors.find((c) => c.id === id);
  if (!competitor) {
    res.status(404).json({ error: 'Competitor not found' });
    return;
  }

  await prisma.competitor.delete({ where: { id } });
  res.json({ success: true });
});

export default router;
