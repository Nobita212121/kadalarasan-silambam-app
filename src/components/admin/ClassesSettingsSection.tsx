import { Clock, Lock, Save, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { apiRequest, formatTime12h } from '../../lib/api';
import type { AdminSlotInfo, AuthAdminUser, ClassSchedule } from '../../types';

interface ClassesSettingsSectionProps {
  token: string;
  currentUser: AuthAdminUser;
  classes: ClassSchedule[];
  onClassesUpdated: () => Promise<void>;
  onTokenRotated: (newToken: string) => void;
}

export function ClassesSettingsSection({
  token,
  currentUser,
  classes,
  onClassesUpdated,
  onTokenRotated,
}: ClassesSettingsSectionProps) {
  const [timings, setTimings] = useState<Record<string, { startTime: string; endTime: string }>>({});
  const [savingClassId, setSavingClassId] = useState<string | null>(null);
  const [classNotice, setClassNotice] = useState<string | null>(null);
  const [classError, setClassError] = useState<string | null>(null);

  const [admins, setAdmins] = useState<AdminSlotInfo[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdNotice, setPwdNotice] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    const initial: Record<string, { startTime: string; endTime: string }> = {};
    for (const cls of classes) {
      initial[cls.id] = { startTime: cls.startTime, endTime: cls.endTime };
    }
    setTimings(initial);
  }, [classes]);

  useEffect(() => {
    apiRequest<{ admins: AdminSlotInfo[] }>('/api/admin/admins', { token })
      .then((res) => setAdmins(res.admins))
      .catch(() => {
        // Non-critical if metadata fails
      });
  }, [token]);

  const handleSaveClassTiming = async (cls: ClassSchedule) => {
    const draft = timings[cls.id];
    if (!draft) return;
    setClassError(null);
    setClassNotice(null);
    setSavingClassId(cls.id);
    try {
      await apiRequest(`/api/admin/classes/${cls.id}`, {
        method: 'PUT',
        token,
        body: {
          startTime: draft.startTime,
          endTime: draft.endTime,
        },
      });
      await onClassesUpdated();
      setClassNotice(
        `Updated ${cls.name} timing to ${formatTime12h(draft.startTime)} – ${formatTime12h(draft.endTime)}.`
      );
    } catch (err) {
      setClassError(err instanceof Error ? err.message : 'Unable to update class schedule.');
    } finally {
      setSavingClassId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdNotice(null);
    if (newPassword !== confirmPassword) {
      setPwdError('New password and confirmation do not match.');
      return;
    }
    setPwdSaving(true);
    try {
      const res = await apiRequest<{ message: string; token: string }>(
        '/api/admin/change-password',
        {
          method: 'POST',
          token,
          body: { currentPassword, newPassword },
        }
      );
      onTokenRotated(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdNotice('Your administrator password has been updated.');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Class Timings &amp; Settings</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure start and end times for all three training schedules and manage administrator security.
        </p>
      </div>

      {/* Three Class Timings Configuration */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <Clock className="h-4 w-4 text-navy-700" />
          <h3 className="text-base font-semibold text-slate-900">
            Configure Academy Class Timings
          </h3>
        </div>

        {classNotice && (
          <div className="mx-5 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
            {classNotice}
          </div>
        )}
        {classError && (
          <div className="mx-5 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {classError}
          </div>
        )}

        <div className="divide-y divide-slate-200">
          {classes.map((cls) => {
            const draft = timings[cls.id] || { startTime: cls.startTime, endTime: cls.endTime };
            return (
              <div
                key={cls.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-base font-semibold text-slate-900">{cls.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    Current: {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      value={draft.startTime}
                      onChange={(e) =>
                        setTimings((prev) => ({
                          ...prev,
                          [cls.id]: { ...draft, startTime: e.target.value },
                        }))
                      }
                      className="px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      value={draft.endTime}
                      onChange={(e) =>
                        setTimings((prev) => ({
                          ...prev,
                          [cls.id]: { ...draft, endTime: e.target.value },
                        }))
                      }
                      className="px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={savingClassId === cls.id}
                    onClick={() => handleSaveClassTiming(cls)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Save className="h-4 w-4" />
                    {savingClassId === cls.id ? 'Saving...' : 'Save Timing'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two Authorized Administrators & Password Change */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
            <ShieldCheck className="h-4 w-4 text-navy-700" />
            <h3 className="text-base font-semibold text-slate-900">
              Authorized Administrator Accounts (2 of 2)
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-3">
            System access is strictly restricted to two authorized administrator accounts.
          </p>

          <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
            {admins.map((admin) => (
              <div key={admin.id} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {admin.fullName}
                    {admin.id === currentUser.id ? ' (You)' : ''}
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    Username: {admin.username}
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600">
                  Admin Slot {admin.slot}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
            <Lock className="h-4 w-4 text-navy-700" />
            <h3 className="text-base font-semibold text-slate-900">
              Update Your Admin Password
            </h3>
          </div>

          {pwdNotice && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
              {pwdNotice}
            </div>
          )}
          {pwdError && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {pwdError}
            </div>
          )}

          <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Password (min. 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>
            <button
              type="submit"
              disabled={pwdSaving}
              className="px-4 py-2 bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              {pwdSaving ? 'Updating...' : 'Change Password'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
