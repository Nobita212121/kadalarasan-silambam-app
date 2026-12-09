import { AlertCircle, Check, Save, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { formatTime12h, getFriendlyErrorMessage, getTodayLocalDate } from '../../lib/api';
import { fetchAttendanceSession, saveAttendanceSession } from '../../lib/firestoreAcademy';
import type { AttendanceSessionResponse, AuthAdminUser, ClassSchedule } from '../../types';

interface AttendanceSectionProps {
  admin: AuthAdminUser;
  classes: ClassSchedule[];
  initialClassId?: string;
  onNavigateToStudents: () => void;
}

export function AttendanceSection({
  admin,
  classes,
  initialClassId,
  onNavigateToStudents,
}: AttendanceSectionProps) {
  const [selectedClassId, setSelectedClassId] = useState(
    initialClassId || classes[0]?.id || 'sat-sun'
  );
  const [selectedDate, setSelectedDate] = useState(getTodayLocalDate());
  const [session, setSession] = useState<AttendanceSessionResponse | null>(null);
  const [draftStatuses, setDraftStatuses] = useState<Record<string, 'present' | 'absent' | null>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialClassId) {
      setSelectedClassId(initialClassId);
    }
  }, [initialClassId]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetchAttendanceSession(admin.workspaceKey, selectedClassId, selectedDate);
      setSession(res);
      const initialMap: Record<string, 'present' | 'absent' | null> = {};
      for (const item of res.roster) {
        initialMap[item.studentCode] = item.status;
      }
      setDraftStatuses(initialMap);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to load class roster.'));
    } finally {
      setLoading(false);
    }
  }, [admin.workspaceKey, selectedClassId, selectedDate]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const setStudentStatus = (studentCode: string, status: 'present' | 'absent') => {
    setSuccessMsg(null);
    setDraftStatuses((prev) => ({ ...prev, [studentCode]: status }));
  };

  const markAll = (status: 'present' | 'absent') => {
    if (!session) return;
    setSuccessMsg(null);
    const updated: Record<string, 'present' | 'absent'> = {};
    for (const item of session.roster) {
      updated[item.studentCode] = status;
    }
    setDraftStatuses(updated);
  };

  const handleSaveSession = async () => {
    if (!session) return;
    setError(null);
    setSuccessMsg(null);

    const recordsToSave = session.roster
      .filter(
        (item) =>
          draftStatuses[item.studentCode] === 'present' ||
          draftStatuses[item.studentCode] === 'absent'
      )
      .map((item) => ({
        studentCode: item.studentCode,
        status: draftStatuses[item.studentCode] as 'present' | 'absent',
      }));

    if (recordsToSave.length === 0) {
      setError('Mark at least one student Present or Absent before saving.');
      return;
    }

    setSaving(true);
    try {
      const savedCount = await saveAttendanceSession(
        admin,
        selectedClassId,
        selectedDate,
        recordsToSave
      );
      await loadRoster();
      setSuccessMsg(
        `Saved attendance for ${savedCount} student${savedCount === 1 ? '' : 's'} on ${selectedDate}.`
      );
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to save attendance.'));
    } finally {
      setSaving(false);
    }
  };

  const draftCounts = session
    ? session.roster.reduce(
        (acc, item) => {
          const st = draftStatuses[item.studentCode];
          if (st === 'present') acc.present += 1;
          else if (st === 'absent') acc.absent += 1;
          else acc.unmarked += 1;
          return acc;
        },
        { present: 0, absent: 0, unmarked: 0 }
      )
    : { present: 0, absent: 0, unmarked: 0 };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            Mark &amp; Correct Attendance
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Select a class schedule and date. Only active students assigned to that class appear below.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <label
            htmlFor="attendance-date"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            Session Date
          </label>
          <input
            id="attendance-date"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />
        </div>
      </div>

      {/* Three Class Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {classes.map((cls) => {
          const active = selectedClassId === cls.id;
          return (
            <button
              key={cls.id}
              type="button"
              onClick={() => setSelectedClassId(cls.id)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                active
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-navy-600'
              }`}
            >
              <p className="text-sm font-semibold">{cls.name}</p>
              <p
                className={`text-xs font-mono tabular-nums mt-1 ${
                  active ? 'text-slate-200' : 'text-slate-500'
                }`}
              >
                {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
              </p>
            </button>
          );
        })}
      </div>

      {/* Schedule Guidance Notice */}
      {session && !session.isScheduledWeekday && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Note: <span className="font-mono">{selectedDate}</span> falls outside the regular{' '}
            <strong>{session.classSchedule.name}</strong> days. You can still record a special or make-up session here.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {successMsg}
        </div>
      )}

      {/* Roster Panel */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : session && session.roster.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-900">
              No active students assigned to {session.classSchedule.name}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Add a student and assign them to this class timing to mark attendance.
            </p>
            <button
              type="button"
              onClick={onNavigateToStudents}
              className="mt-4 px-4 py-2 bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium rounded-lg whitespace-nowrap"
            >
              Go to Student Directory
            </button>
          </div>
        ) : session ? (
          <>
            {/* Session Toolbar */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-slate-700 tabular-nums">
                <span className="font-semibold text-slate-900">{session.roster.length}</span>{' '}
                Active Students ·{' '}
                <span className="text-emerald-700 font-medium">{draftCounts.present} Present</span>{' '}
                · <span className="text-red-700 font-medium">{draftCounts.absent} Absent</span>
                {draftCounts.unmarked > 0 ? ` · ${draftCounts.unmarked} Unmarked` : ''}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => markAll('present')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => markAll('absent')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Mark All Absent
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveSession}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Saving...' : 'Save Attendance'}
                </button>
              </div>
            </div>

            {/* Student Roster Rows */}
            <div className="divide-y divide-slate-200">
              {session.roster.map((student) => {
                const current = draftStatuses[student.studentCode];
                return (
                  <div
                    key={student.studentCode}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 text-xs text-slate-500">
                        <span className="font-mono tabular-nums font-semibold text-navy-900">
                          {student.studentCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{student.mobile}</span>
                        {student.isMarked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">Saved record</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm sm:text-base font-semibold text-slate-900 mt-0.5 truncate">
                        {student.fullName}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setStudentStatus(student.studentCode, 'present')}
                        className={`flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap ${
                          current === 'present'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentStatus(student.studentCode, 'absent')}
                        className={`flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap ${
                          current === 'absent'
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-red-500 hover:text-red-700'
                        }`}
                      >
                        <X className="h-4 w-4" />
                        Absent
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
