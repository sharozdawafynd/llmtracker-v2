import { Request, Response, NextFunction } from 'express';

// Simple in-memory rate limiter (per IP)
const hits = new Map<string, { count: number; resetAt: number }>();

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of hits) {
    if (now > val.resetAt) hits.delete(key);
  }
}, 5 * 60 * 1000);

/**
 * Check if a request should be rate-limited.
 * @param ip Client IP address
 * @param limit Max requests allowed per window
 * @param windowMs Time window in milliseconds
 * @returns true if the request is allowed, false if rate-limited
 */
export function rateLimit(
  ip: string,
  limit: number = 30,
  windowMs: number = 60 * 1000
): boolean {
  const now = Date.now();
  const entry = hits.get(ip);

  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }

  entry.count++;
  if (entry.count > limit) {
    return false;
  }

  return true;
}

export function rateLimitMiddleware(limit: number = 30, windowMs: number = 60 * 1000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
    if (!rateLimit(ip, limit, windowMs)) {
      res.status(429).json({ error: 'Too many requests. Please wait.' });
      return;
    }
    next();
  };
}
