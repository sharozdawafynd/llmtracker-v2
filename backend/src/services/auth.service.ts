import jwt from 'jsonwebtoken';
import { config } from '../config';
import { prisma } from '../prisma';

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface GoogleUserInfo {
  email: string;
  name: string;
  picture: string;
  sub: string; // Google user ID
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ userId }, config.jwtSecret, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

export function signRefreshToken(userId: string): string {
  return jwt.sign({ userId }, config.jwtRefreshSecret, { expiresIn: REFRESH_TOKEN_EXPIRY });
}

export function signTokenPair(userId: string): TokenPair {
  return {
    accessToken: signAccessToken(userId),
    refreshToken: signRefreshToken(userId),
  };
}

export function verifyRefreshToken(token: string): { userId: string } {
  return jwt.verify(token, config.jwtRefreshSecret) as { userId: string };
}

/**
 * Exchange a Google authorization code for user info via Google's token endpoint.
 */
export async function exchangeGoogleCode(code: string, redirectUri: string): Promise<GoogleUserInfo> {
  // Exchange code for tokens
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenRes.ok) {
    const err = await tokenRes.text();
    throw new Error(`Google token exchange failed: ${err}`);
  }

  const tokens = await tokenRes.json();

  // Get user info from the ID token
  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });

  if (!userInfoRes.ok) {
    throw new Error('Failed to get Google user info');
  }

  const userInfo = await userInfoRes.json();
  return {
    email: userInfo.email,
    name: userInfo.name,
    picture: userInfo.picture,
    sub: userInfo.sub,
  };
}

/**
 * Verify a Google One Tap credential (ID token).
 */
export async function verifyGoogleOneTapToken(credential: string): Promise<GoogleUserInfo> {
  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${credential}`
  );
  if (!res.ok) {
    throw new Error('Invalid Google ID token');
  }

  const payload = await res.json();
  if (payload.aud !== config.googleClientId) {
    throw new Error('Token audience mismatch');
  }

  if (!payload.email) {
    throw new Error('No email in token');
  }

  return {
    email: payload.email,
    name: payload.name || '',
    picture: payload.picture || '',
    sub: payload.sub,
  };
}

/**
 * Find or create a user from Google user info.
 * Returns the user ID.
 */
export async function findOrCreateUser(info: GoogleUserInfo): Promise<string> {
  let user = await prisma.user.findUnique({ where: { email: info.email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email: info.email,
        name: info.name,
        image: info.picture,
        accounts: {
          create: {
            type: 'oauth',
            provider: 'google',
            providerAccountId: info.sub,
          },
        },
      },
    });
  }
  return user.id;
}

/**
 * Get user info for the /me endpoint.
 */
export async function getUserInfo(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      image: true,
      onboarded: true,
      workspaces: { select: { id: true }, take: 1 },
    },
  });
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    onboarded: user.onboarded,
    hasWorkspaces: user.workspaces.length > 0,
  };
}
