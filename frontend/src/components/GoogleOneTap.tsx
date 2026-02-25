import { useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth-context';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: any) => void;
          prompt: (callback?: (notification: any) => void) => void;
          cancel: () => void;
        };
      };
    };
  }
}

export default function GoogleOneTap() {
  const { status, signInWithOneTap } = useAuth();
  const navigate = useNavigate();

  const handleCredentialResponse = useCallback(
    async (response: { credential: string }) => {
      const ok = await signInWithOneTap(response.credential);
      if (ok) {
        // Check if user has workspaces
        try {
          const baseUrl = (window as any).__API_URL__ || '';
          const res = await fetch(`${baseUrl}/api/workspace/check`, {
            headers: {
              'Authorization': `Bearer ${(await import('../api')).getAccessToken()}`,
            },
          });
          const data = await res.json();
          if (data.hasWorkspace) {
            navigate('/dashboard');
          } else {
            navigate('/onboarding');
          }
        } catch {
          navigate('/dashboard');
        }
      }
    },
    [navigate, signInWithOneTap]
  );

  useEffect(() => {
    if (status === 'authenticated') return;
    if (status === 'loading') return;

    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
    if (!clientId) return;

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredentialResponse,
        auto_select: true,
        cancel_on_tap_outside: false,
      });
      window.google?.accounts.id.prompt();
    };
    document.head.appendChild(script);

    return () => {
      window.google?.accounts.id.cancel();
      script.remove();
    };
  }, [status, handleCredentialResponse]);

  return null;
}
