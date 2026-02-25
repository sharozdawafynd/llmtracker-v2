import { Router, Response } from 'express';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';
import { prisma } from '../prisma';
import { triggerScan } from '../services/radar.service';
import { suggestCompetitors } from '../services/suggest.service';

const router = Router();

// POST /api/onboarding — Complete onboarding
router.post('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { domain, workspaceName, location, language, brandReach, competitors } = req.body;

    if (!domain || !workspaceName) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) { res.status(404).json({ error: 'User not found' }); return; }

    // Check for duplicate domain (case-insensitive)
    const cleanDomain = domain.replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase();
    const userWorkspaces = await prisma.workspace.findMany({
      where: { userId },
      select: { id: true, domain: true, name: true },
    });
    const existing = userWorkspaces.find(
      (w) => w.domain.toLowerCase() === cleanDomain
    );

    if (existing) {
      await prisma.user.update({
        where: { id: userId },
        data: { onboarded: true, activeWorkspaceId: existing.id },
      });
      res.json({ workspace: existing, scanId: null });
      return;
    }

    // Create workspace
    const workspace = await prisma.workspace.create({
      data: {
        name: workspaceName,
        domain: domain.replace(/^https?:\/\//, '').replace(/\/$/, ''),
        location: location || 'US',
        language: language || 'en',
        brandReach: brandReach || 'national',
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

    // Mark user as onboarded
    await prisma.user.update({
      where: { id: userId },
      data: { onboarded: true },
    });

    // Trigger initial scan
    try {
      const scanId = await triggerScan(
        workspace.id,
        workspace.domain,
        [],
        workspace.competitors.map((c) => c.domain)
      );
      res.json({ workspace, scanId });
    } catch {
      res.json({ workspace, scanId: null });
    }
  } catch (error: any) {
    console.error('[onboarding]', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/onboarding/suggest-competitors — AI-suggest competitors
router.post('/suggest-competitors', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { domain } = req.body;
    if (!domain) {
      res.status(400).json({ error: 'Domain required' });
      return;
    }

    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    const result = await suggestCompetitors(domain, ip);

    if (result.error) {
      res.status(result.error === 'Too many requests. Please wait.' ? 429 : 502).json({ error: result.error });
      return;
    }

    res.json({ competitors: result.competitors, cached: result.cached });
  } catch (error: any) {
    console.error('[suggest-competitors]', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
