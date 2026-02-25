/**
 * Fetch wrapper that attaches Bearer token to all requests
 * and handles 401 refresh automatically.
 */

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;

// Runtime API URL injection for Docker (set via docker-entrypoint.sh)
function getBaseUrl(): string {
  return (window as any).__API_URL__ || '';
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) return false;

  try {
    const res = await fetch(`${getBaseUrl()}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      localStorage.removeItem('refreshToken');
      accessToken = null;
      return false;
    }

    const data = await res.json();
    accessToken = data.accessToken;
    localStorage.setItem('refreshToken', data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const baseUrl = getBaseUrl();
  const fullUrl = url.startsWith('http') ? url : `${baseUrl}${url}`;

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  // Set content-type for JSON bodies
  if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let res = await fetch(fullUrl, { ...options, headers });

  // If 401, try refreshing the token once
  if (res.status === 401 && accessToken) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => { refreshPromise = null; });
    }

    const refreshed = await refreshPromise;
    if (refreshed) {
      headers['Authorization'] = `Bearer ${accessToken}`;
      res = await fetch(fullUrl, { ...options, headers });
    }
  }

  return res;
}

export const api = {
  async get(url: string) {
    const res = await fetchWithAuth(url);
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: 'Request failed' }));
      throw { status: res.status, ...data };
    }
    return res.json();
  },

  async post(url: string, body?: any) {
    const res = await fetchWithAuth(url, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: 'Request failed' }));
      throw { status: res.status, ...data };
    }
    return res.json();
  },

  async delete(url: string, body?: any) {
    const res = await fetchWithAuth(url, {
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: 'Request failed' }));
      throw { status: res.status, ...data };
    }
    return res.json();
  },

  // Raw fetch with auth (for when you need the Response object)
  fetch: fetchWithAuth,
};
