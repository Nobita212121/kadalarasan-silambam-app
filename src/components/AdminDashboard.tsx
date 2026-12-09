import {
  BarChart3,
  CalendarCheck,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu,
  Phone,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { listAdminClasses } from '../lib/firestoreAcademy';
import type { AcademyInfo, AuthAdminUser, ClassSchedule } from '../types';
import { AcademyLogo } from './AcademyLogo';
import { AttendanceSection } from './admin/AttendanceSection';
import { ClassesSettingsSection } from './admin/ClassesSettingsSection';
import { OverviewSection } from './admin/OverviewSection';
import { ReportsSection } from './admin/ReportsSection';
import { StudentsSection } from './admin/StudentsSection';

type AdminTab = 'overview' | 'students' | 'attendance' | 'reports' | 'settings';

interface AdminDashboardProps {
  user: AuthAdminUser;
  academyInfo: AcademyInfo;
  onLogout: () => void;
  onAdminUpdated: (nextAdmin: AuthAdminUser) => void;
  onRefreshAcademyInfo: () => Promise<void>;
}

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'reports', label: 'Monthly Reports', icon: BarChart3 },
  { id: 'settings', label: 'Class Timings', icon: Clock },
];

export function AdminDashboard({
  user,
  academyInfo,
  onLogout,
  onAdminUpdated,
  onRefreshAcademyInfo,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [classes, setClasses] = useState<ClassSchedule[]>(academyInfo.classes);
  const [attendanceClassId, setAttendanceClassId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const refreshClasses = useCallback(async () => {
    try {
      const nextClasses = await listAdminClasses();
      setClasses(nextClasses);
      await onRefreshAcademyInfo();
    } catch {
      // Fallback to existing classes
    }
  }, [onRefreshAcademyInfo]);

  useEffect(() => {
    setClasses(academyInfo.classes);
  }, [academyInfo.classes]);

  const handleNavClick = (tab: AdminTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 bg-navy-900 text-white shrink-0 border-r border-navy-800">
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <AcademyLogo size="sm" className="border-white/20" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-white leading-tight truncate">
                Kadalarasan Silambam
              </p>
              <p className="text-xs text-slate-300 truncate">Sports &amp; Martial Arts</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Administrator navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-navy-900 font-semibold'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-5 border-t border-white/10 space-y-3 text-xs text-slate-300">
          <div className="min-w-0">
            <p className="font-semibold text-white truncate">{user.fullName}</p>
            <p className="text-slate-400 truncate">
              Admin Slot {user.slot} · @{user.username}
            </p>
          </div>
          <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 text-slate-400">
            <Phone className="h-3.5 w-3.5 shrink-0" />
            <span>
              Master {academyInfo.masterName} · {academyInfo.contact}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-navy-800 hover:bg-navy-700 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 bg-navy-900 text-white border-b border-navy-800 h-14 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 text-white hover:bg-white/10 rounded-lg"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold truncate">{activeNavLabel}</span>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-navy-800 hover:bg-navy-700 border border-white/15 rounded-lg whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-navy-900 text-white flex flex-col justify-between p-5 z-10">
            <div>
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/15">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AcademyLogo size="sm" className="border-white/20" />
                  <span className="text-sm font-bold truncate">Kadalarasan Academy</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 text-slate-300 hover:text-white rounded-lg"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="mt-5 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-white text-navy-900 font-semibold'
                          : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 border-t border-white/15 text-xs text-slate-300 space-y-1 min-w-0">
              <p className="font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-slate-400 truncate">
                Admin Slot {user.slot} · @{user.username}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Desktop Top Header */}
        <header className="hidden lg:flex bg-white border-b border-slate-200 h-16 px-8 items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-sm text-slate-500 whitespace-nowrap">
            <span>Kadalarasan Silambam Academy</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900">{activeNavLabel}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 whitespace-nowrap shrink-0">
            <span>
              Signed in as <strong className="text-slate-900">{user.fullName}</strong>
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewSection
              workspaceKey={user.workspaceKey}
              onNavigateToAttendance={(classId) => {
                setAttendanceClassId(classId);
                setActiveTab('attendance');
              }}
              onNavigateToStudents={() => setActiveTab('students')}
            />
          )}
          {activeTab === 'students' && (
            <StudentsSection workspaceKey={user.workspaceKey} classes={classes} />
          )}
          {activeTab === 'attendance' && (
            <AttendanceSection
              admin={user}
              classes={classes}
              initialClassId={attendanceClassId}
              onNavigateToStudents={() => setActiveTab('students')}
            />
          )}
          {activeTab === 'reports' && (
            <ReportsSection workspaceKey={user.workspaceKey} classes={classes} />
          )}
          {activeTab === 'settings' && (
            <ClassesSettingsSection
              currentUser={user}
              classes={classes}
              onClassesUpdated={refreshClasses}
              onAdminUpdated={onAdminUpdated}
            />
          )}
        </main>
      </div>
    </div>
  );
}
