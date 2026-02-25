import { Router, Request, Response } from 'express';
import { config } from '../config';
import {
  exchangeGoogleCode,
  verifyGoogleOneTapToken,
  findOrCreateUser,
  signTokenPair,
  verifyRefreshToken,
  getUserInfo,
} from '../services/auth.service';
import { requireAuth } from '../middleware/auth';
import { AuthRequest } from '../types';

const router = Router();

// POST /api/auth/google — Exchange Google auth code for JWT pair
router.post('/google', async (req: Request, res: Response) => {
  try {
    const { code, redirectUri } = req.body;
    if (!code) {
      res.status(400).json({ error: 'Missing authorization code' });
      return;
    }

    const callbackUri = redirectUri || `${config.frontendUrl}/auth/callback`;
    const userInfo = await exchangeGoogleCode(code, callbackUri);
    const userId = await findOrCreateUser(userInfo);
    const tokens = signTokenPair(userId);
    const user = await getUserInfo(userId);

    res.json({ ...tokens, user });
  } catch (error: any) {
    console.error('[auth/google]', error.message);
    res.status(401).json({ error: error.message });
  }
});

// POST /api/auth/google-onetap — Verify Google One Tap credential, return JWT pair
router.post('/google-onetap', async (req: Request, res: Response) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      res.status(400).json({ error: 'Missing credential' });
      return;
    }

    const userInfo = await verifyGoogleOneTapToken(credential);
    const userId = await findOrCreateUser(userInfo);
    const tokens = signTokenPair(userId);
    const user = await getUserInfo(userId);

    res.json({ ...tokens, user });
  } catch (error: any) {
    console.error('[auth/google-onetap]', error.message);
    res.status(401).json({ error: error.message });
  }
});

// POST /api/auth/refresh — Refresh access token
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      res.status(400).json({ error: 'Missing refresh token' });
      return;
    }

    const payload = verifyRefreshToken(refreshToken);
    const tokens = signTokenPair(payload.userId);
    const user = await getUserInfo(payload.userId);

    res.json({ ...tokens, user });
  } catch {
    res.status(401).json({ error: 'Invalid refresh token' });
  }
});

// GET /api/auth/me — Return current user info
router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  const user = await getUserInfo(req.userId!);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

export default router;
