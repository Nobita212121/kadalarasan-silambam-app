import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { LoginView } from './components/LoginView';
import { StudentDashboard } from './components/StudentDashboard';
import { fetchPublicAcademyInfo } from './lib/firestoreAcademy';
import type { AcademyInfo, AuthAdminUser, StudentDashboardData } from './types';

export default function App() {
  const [academyInfo, setAcademyInfo] = useState<AcademyInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);

  // Authenticated session data is held strictly in React memory
  const [adminUser, setAdminUser] = useState<AuthAdminUser | null>(null);
  const [studentPortalData, setStudentPortalData] = useState<StudentDashboardData | null>(null);

  const loadAcademyInfo = useCallback(async () => {
    try {
      const info = await fetchPublicAcademyInfo();
      setAcademyInfo(info);
      setInfoError(null);
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Unable to reach academy database.');
    } finally {
      setLoadingInfo(false);
    }
  }, []);

  useEffect(() => {
    void loadAcademyInfo();
  }, [loadAcademyInfo]);

  const handleLogout = () => {
    setAdminUser(null);
    setStudentPortalData(null);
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

  if (adminUser) {
    return (
      <AdminDashboard
        user={adminUser}
        academyInfo={academyInfo}
        onLogout={handleLogout}
        onAdminUpdated={(nextAdmin) => setAdminUser(nextAdmin)}
        onRefreshAcademyInfo={loadAcademyInfo}
      />
    );
  }

  if (studentPortalData) {
    return <StudentDashboard data={studentPortalData} onLogout={handleLogout} />;
  }

  return (
    <LoginView
      academyInfo={academyInfo}
      onAdminAuthenticated={(admin) => {
        setAdminUser(admin);
        setStudentPortalData(null);
      }}
      onStudentAuthenticated={(portalData) => {
        setStudentPortalData(portalData);
        setAdminUser(null);
      }}
      onSetupCompleted={loadAcademyInfo}
    />
  );
}
