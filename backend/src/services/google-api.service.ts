import { prisma } from '../prisma';
import { config } from '../config';

export async function getValidAccessToken(integrationId: string): Promise<string | null> {
  const integration = await prisma.integration.findUnique({
    where: { id: integrationId },
  });

  if (!integration || !integration.accessToken) return null;

  // Check if token is expired (with 5 min buffer)
  if (integration.expiresAt && new Date(integration.expiresAt) < new Date(Date.now() + 5 * 60 * 1000)) {
    if (!integration.refreshToken) {
      console.error(`[google-api] No refresh token for integration ${integrationId} (type: ${integration.type})`);
      return null;
    }

    // Refresh the token
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        refresh_token: integration.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[google-api] Token refresh failed for ${integration.type}:`, res.status, errText);
      return null;
    }

    const tokens = await res.json();
    await prisma.integration.update({
      where: { id: integrationId },
      data: {
        accessToken: tokens.access_token,
        expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
      },
    });

    console.log(`[google-api] Token refreshed for ${integration.type}`);
    return tokens.access_token;
  }

  return integration.accessToken;
}
