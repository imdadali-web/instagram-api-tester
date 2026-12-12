import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getSession, logout } from './services/apiClient.js';
import DashboardLayout from './components/layout/DashboardLayout.jsx';
import { LoadingState } from './components/layout/StateFeedback.jsx';
import LoginPage from './pages/LoginPage.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import ConnectedAccountsPage from './pages/ConnectedAccountsPage.jsx';
import CreatePostPage from './pages/CreatePostPage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import PublishingHistoryPage from './pages/PublishingHistoryPage.jsx';

export default function App() {
  const [session, setSession] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  const refreshSession = useCallback(async () => {
    setIsCheckingSession(true);
    try {
      const res = await getSession();
      setSession(res.data);
    } catch {
      setSession({
        authenticated: false,
        username: null,
        mode: null,
        metaOauthEnabled: false,
      });
    } finally {
      setIsCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      setSession((prev) => ({
        authenticated: false,
        username: null,
        mode: prev?.mode || null,
        metaOauthEnabled: prev?.metaOauthEnabled ?? false,
      }));
    }
  }

  if (isCheckingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm">
          <LoadingState message="Checking workspace session..." />
        </div>
      </div>
    );
  }

  if (!session?.authenticated) {
    return (
      <Routes>
        <Route
          path="/login"
          element={
            <LoginPage
              serverMode={session?.mode}
              onLoginSuccess={(data) => setSession(data)}
            />
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <DashboardLayout session={session} onLogout={handleLogout}>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route
          path="/accounts"
          element={
            <ConnectedAccountsPage
              serverMode={session.mode}
              metaOauthEnabled={Boolean(session.metaOauthEnabled)}
            />
          }
        />
        <Route path="/create" element={<CreatePostPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/history" element={<PublishingHistoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </DashboardLayout>
  );
}
