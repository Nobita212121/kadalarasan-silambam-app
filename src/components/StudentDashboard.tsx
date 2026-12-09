import { Calendar, Clock, LogOut, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, formatTime12h } from '../lib/api';
import type { StudentDashboardData } from '../types';
import { AcademyLogo } from './AcademyLogo';

interface StudentDashboardProps {
  token: string;
  onLogout: () => void;
}

export function StudentDashboard({ token, onLogout }: StudentDashboardProps) {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<StudentDashboardData>('/api/student/dashboard', { token })
      .then((res) => {
        if (active) {
          setData(res);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load attendance summary.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-navy-900 text-white border-b border-navy-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <AcademyLogo size="sm" className="border-white/20" />
            <span className="text-sm sm:text-base font-bold tracking-tight truncate">
              Kadalarasan Silambam Academy
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-navy-800 hover:bg-navy-700 border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {loading ? (
          <div className="space-y-6">
            <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          </div>
        ) : error ? (
          <div className="bg-white border border-red-200 rounded-xl p-6 text-center">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={onLogout}
              className="mt-4 px-4 py-2 bg-navy-900 text-white text-sm font-medium rounded-lg hover:bg-navy-800 whitespace-nowrap"
            >
              Return to Login
            </button>
          </div>
        ) : data ? (
          <div className="space-y-6">
            {/* Student Identity & Assigned Class Timing */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
                <div>
                  <p className="text-xs font-medium text-slate-500">Student Profile</p>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                    {data.student.fullName}
                  </h1>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium text-slate-500">Student ID</p>
                  <p className="text-lg font-mono tabular-nums font-semibold text-navy-900 mt-1">
                    {data.student.studentCode}
                  </p>
                </div>
              </div>

              <div className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2 text-slate-700">
                  <Calendar className="h-4 w-4 text-navy-700 shrink-0" />
                  <span className="text-slate-500">Assigned Class:</span>
                  <span className="font-semibold text-slate-900">
                    {data.student.classSchedule.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <Clock className="h-4 w-4 text-navy-700 shrink-0" />
                  <span className="text-slate-500">Timing:</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatTime12h(data.student.classSchedule.startTime)} –{' '}
                    {formatTime12h(data.student.classSchedule.endTime)}
                  </span>
                </div>
              </div>
            </section>

            {/* Attendance Percentages */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-600">
                    Current Month Attendance
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{data.student.currentMonth.label}</p>
                </div>
                <div className="my-6">
                  <p className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-navy-900">
                    {data.student.currentMonth.percentage.toFixed(1)}%
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                  <span>Present / Scheduled Days</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {data.student.currentMonth.presentDays} / {data.student.currentMonth.scheduledDays}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-600">
                    Overall Attendance
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">All recorded academy sessions</p>
                </div>
                <div className="my-6">
                  <p className="text-4xl sm:text-5xl font-bold font-mono tabular-nums text-navy-900">
                    {data.student.overall.percentage.toFixed(1)}%
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                  <span>Total Present / Scheduled Days</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {data.student.overall.presentDays} / {data.student.overall.scheduledDays}
                  </span>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>{data?.academy.academyName || 'Kadalarasan Silambam Sports & Martial Arts Academy'}</span>
          <span className="inline-flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5" />
            Master {data?.academy.masterName || 'Moorthi'} ·{' '}
            <span className="font-mono tabular-nums">{data?.academy.contact || '9840161381'}</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
