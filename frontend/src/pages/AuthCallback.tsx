import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { setAccessToken } from '../api';
import { useAuth } from '../auth-context';

export default function AuthCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = searchParams.get('code');
    if (!code) {
      setError('No authorization code received');
      return;
    }

    const baseUrl = (window as any).__API_URL__ || '';
    const redirectUri = `${window.location.origin}/auth/callback`;

    fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirectUri }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Authentication failed');
        const data = await res.json();
        setAccessToken(data.accessToken);
        localStorage.setItem('refreshToken', data.refreshToken);
        await refreshUser();

        // Redirect based on user state
        if (data.user?.hasWorkspaces) {
          navigate('/dashboard', { replace: true });
        } else {
          navigate('/onboarding', { replace: true });
        }
      })
      .catch((err) => {
        console.error('Auth callback error:', err);
        setError('Authentication failed. Please try again.');
      });
  }, [searchParams, navigate, refreshUser]);

  if (error) {
    return (
      <div className="min-h-screen bg-[var(--clay-50)] flex items-center justify-center px-4">
        <div className="text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <a href="/signin" className="text-[var(--clay-600)] underline">Back to sign in</a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--clay-50)] flex items-center justify-center">
      <div className="text-center">
        <div className="w-6 h-6 border-2 border-[var(--clay-300)] border-t-[var(--clay-600)] rounded-full animate-spin mx-auto mb-4" />
        <p className="text-[var(--clay-500)] text-sm">Signing you in...</p>
      </div>
    </div>
  );
}
