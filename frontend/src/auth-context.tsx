import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { api, setAccessToken, getAccessToken } from './api';

interface User {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  onboarded: boolean;
  hasWorkspaces: boolean;
}

interface AuthContextType {
  user: User | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';
  signIn: () => void;
  signInWithOneTap: (credential: string) => Promise<boolean>;
  signOut: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  status: 'loading',
  signIn: () => {},
  signInWithOneTap: async () => false,
  signOut: () => {},
  refreshUser: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

function getBaseUrl(): string {
  return (window as any).__API_URL__ || '';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>('loading');

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get('/api/auth/me');
      setUser(data.user);
      setStatus('authenticated');
    } catch {
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  // Initialize: try to restore session from refresh token
  useEffect(() => {
    const refreshToken = localStorage.getItem('refreshToken');
    if (!refreshToken) {
      setStatus('unauthenticated');
      return;
    }

    // Try to refresh the access token
    fetch(`${getBaseUrl()}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Refresh failed');
        const data = await res.json();
        setAccessToken(data.accessToken);
        localStorage.setItem('refreshToken', data.refreshToken);
        setUser(data.user);
        setStatus('authenticated');
      })
      .catch(() => {
        localStorage.removeItem('refreshToken');
        setAccessToken(null);
        setStatus('unauthenticated');
      });
  }, []);

  const signIn = useCallback(() => {
    // Redirect to Google OAuth consent
    const clientId = (window as any).__GOOGLE_CLIENT_ID__ || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
    const redirectUri = `${window.location.origin}/auth/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'consent',
    });
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }, []);

  const signInWithOneTap = useCallback(async (credential: string): Promise<boolean> => {
    try {
      const res = await fetch(`${getBaseUrl()}/api/auth/google-onetap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });

      if (!res.ok) return false;

      const data = await res.json();
      setAccessToken(data.accessToken);
      localStorage.setItem('refreshToken', data.refreshToken);
      setUser(data.user);
      setStatus('authenticated');
      return true;
    } catch {
      return false;
    }
  }, []);

  const signOut = useCallback(() => {
    setAccessToken(null);
    localStorage.removeItem('refreshToken');
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, signIn, signInWithOneTap, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
