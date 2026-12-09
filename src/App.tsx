import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { LoginView } from './components/LoginView';
import { StudentDashboard } from './components/StudentDashboard';
import { apiRequest } from './lib/api';
import type { AcademyInfo, AuthUser } from './types';

export default function App() {
  const [academyInfo, setAcademyInfo] = useState<AcademyInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Session token and authenticated user are held strictly in React memory
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const loadAcademyInfo = useCallback(async () => {
    try {
      const info = await apiRequest<AcademyInfo>('/api/public/academy-info');
      setAcademyInfo(info);
      setInfoError(null);
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Unable to reach academy server.');
    } finally {
      setLoadingInfo(false);
    }
  }, []);

  useEffect(() => {
    void loadAcademyInfo();
  }, [loadAcademyInfo]);

  const handleLoginSuccess = (newToken: string, authedUser: AuthUser) => {
    setToken(newToken);
    setUser(authedUser);
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
  };

  if (loadingInfo) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 mx-auto rounded-full border-2 border-navy-900 border-t-transparent animate-spin" />
          <p className="text-sm font-medium text-slate-600">
            Loading Kadalarasan Silambam Academy...
          </p>
        </div>
      </div>
    );
  }

  if (infoError || !academyInfo) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-slate-900">Service Unavailable</h1>
          <p className="text-sm text-slate-600">
            {infoError || 'Could not load academy configuration.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadingInfo(true);
              void loadAcademyInfo();
            }}
            className="px-4 py-2 bg-navy-900 text-white text-sm font-medium rounded-lg hover:bg-navy-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <LoginView
        academyInfo={academyInfo}
        onLoginSuccess={handleLoginSuccess}
        onSetupCompleted={loadAcademyInfo}
      />
    );
  }

  if (user.role === 'student') {
    return <StudentDashboard token={token} onLogout={handleLogout} />;
  }

  return (
    <AdminDashboard
      token={token}
      user={user}
      academyInfo={academyInfo}
      onLogout={handleLogout}
      onTokenRotated={(nextToken) => setToken(nextToken)}
      onRefreshAcademyInfo={loadAcademyInfo}
    />
  );
}
