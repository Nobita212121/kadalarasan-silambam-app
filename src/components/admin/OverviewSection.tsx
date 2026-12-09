import { ArrowRight, CalendarCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatTime12h, getCurrentLocalMonth, getFriendlyErrorMessage } from '../../lib/api';
import { fetchAdminOverview } from '../../lib/firestoreAcademy';
import type { AdminOverviewData } from '../../types';

interface OverviewSectionProps {
  workspaceKey: string;
  onNavigateToAttendance: (classId: string) => void;
  onNavigateToStudents: () => void;
}

export function OverviewSection({
  workspaceKey,
  onNavigateToAttendance,
  onNavigateToStudents,
}: OverviewSectionProps) {
  const [month, setMonth] = useState(getCurrentLocalMonth());
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOverview(workspaceKey, month);
      setData(res);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to load overview metrics.'));
    } finally {
      setLoading(false);
    }
  }, [workspaceKey, month]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Academy Overview</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Enrollment, today&apos;s attendance, and monthly statistics across all three schedules.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label
            htmlFor="overview-month"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            Report Month
          </label>
          <input
            id="overview-month"
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            className="px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Total Students</p>
              <p className="text-3xl font-bold font-mono tabular-nums text-navy-900 mt-2">
                {data.students.total}
              </p>
              <p className="text-xs text-slate-600 mt-2 tabular-nums">
                {data.students.active} Active · {data.students.inactive} Inactive
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                Today&apos;s Attendance ({data.todayDate})
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-navy-900 mt-2">
                {data.todaySummary.percentage.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-600 mt-2 tabular-nums">
                {data.todaySummary.present} Present · {data.todaySummary.absent} Absent (
                {data.todaySummary.marked} marked)
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                {data.monthLabel} Attendance Rate
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-navy-900 mt-2">
                {data.monthlySummary.percentage.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-600 mt-2 tabular-nums">
                {data.monthlySummary.present} Present · {data.monthlySummary.absent} Absent
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">
                {data.monthLabel} Class Sessions
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums text-navy-900 mt-2">
                {data.monthlySummary.sessionsHeld}
              </p>
              <p className="text-xs text-slate-600 mt-2">
                Across {data.classes.length} active training batches
              </p>
            </div>
          </div>

          {/* Class-wise Breakdown Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Class-Wise Student Counts &amp; Attendance ({data.monthLabel})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attendance is tracked separately for each schedule and stored permanently in Cloud Firestore.
                </p>
              </div>
              {data.students.total === 0 && (
                <button
                  type="button"
                  onClick={onNavigateToStudents}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-navy-900 hover:bg-navy-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5" />
                  Add First Student
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-5">Class Schedule</th>
                    <th className="py-3 px-4">Timing</th>
                    <th className="py-3 px-4 text-right">Students (Active / Total)</th>
                    <th className="py-3 px-4 text-right">Today</th>
                    <th className="py-3 px-4 text-right">Month Sessions</th>
                    <th className="py-3 px-4 text-right">Monthly %</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {data.classes.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-slate-900 whitespace-nowrap">
                        {cls.name}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {cls.activeStudents} / {cls.totalStudents}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {cls.today.marked > 0
                          ? `${cls.today.present}/${cls.today.marked} (${cls.today.percentage.toFixed(0)}%)`
                          : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {cls.monthly.sessionsHeld}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-navy-900 whitespace-nowrap">
                        {cls.monthly.percentage.toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigateToAttendance(cls.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-900 bg-navy-50 hover:bg-navy-100 rounded-md transition-colors whitespace-nowrap"
                        >
                          <CalendarCheck className="h-3.5 w-3.5" />
                          Mark Attendance
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
