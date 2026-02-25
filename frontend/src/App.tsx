import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth-context';
import ProtectedRoute from './components/ProtectedRoute';

// Pages
import Landing from './pages/Landing';
import SignIn from './pages/SignIn';
import AuthCallback from './pages/AuthCallback';
import Onboarding from './pages/Onboarding';
import DashboardLayout from './pages/dashboard/Layout';
import Visibility from './pages/dashboard/Visibility';
import Mentions from './pages/dashboard/Mentions';
import Prompts from './pages/dashboard/Prompts';
import Research from './pages/dashboard/Research';
import Traffic from './pages/dashboard/Traffic';
import AiTraffic from './pages/dashboard/AiTraffic';
import AiOverviews from './pages/dashboard/AiOverviews';
import Integrations from './pages/dashboard/Integrations';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<Landing />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/auth/callback" element={<AuthCallback />} />

          {/* Protected routes */}
          <Route path="/onboarding" element={
            <ProtectedRoute><Onboarding /></ProtectedRoute>
          } />

          <Route path="/dashboard" element={
            <ProtectedRoute><DashboardLayout /></ProtectedRoute>
          }>
            <Route index element={<Navigate to="visibility" replace />} />
            <Route path="visibility" element={<Visibility />} />
            <Route path="mentions" element={<Mentions />} />
            <Route path="prompts" element={<Prompts />} />
            <Route path="research" element={<Research />} />
            <Route path="traffic" element={<Traffic />} />
            <Route path="ai-traffic" element={<AiTraffic />} />
            <Route path="ai-overviews" element={<AiOverviews />} />
            <Route path="integrations" element={<Integrations />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
