import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth-context';

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--clay-50)] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[var(--clay-300)] border-t-[var(--clay-600)] rounded-full animate-spin" />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/signin" replace />;
  }

  return <>{children}</>;
}
