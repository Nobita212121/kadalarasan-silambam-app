import { Eye, EyeOff, Lock, Phone, ShieldCheck, User, UserCheck } from 'lucide-react';
import React, { useState } from 'react';
import { formatTime12h, getFriendlyErrorMessage } from '../lib/api';
import {
  loginAdminWithPassword,
  loginStudentWithPassword,
  setupInitialAdmins,
} from '../lib/firestoreAcademy';
import type { AcademyInfo, AuthAdminUser, StudentDashboardData } from '../types';
import { AcademyLogo } from './AcademyLogo';

interface LoginViewProps {
  academyInfo: AcademyInfo;
  onAdminAuthenticated: (user: AuthAdminUser) => void;
  onStudentAuthenticated: (data: StudentDashboardData) => void;
  onSetupCompleted: () => Promise<void>;
}

const SAVED_STUDENT_ID_KEY = 'ksa_saved_student_id';
const SAVED_ADMIN_USERNAME_KEY = 'ksa_saved_admin_username';

function readSavedValue(key: string): string {
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeSavedValue(key: string, value: string): void {
  try {
    if (value) {
      window.localStorage.setItem(key, value);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
}

export function LoginView({
  academyInfo,
  onAdminAuthenticated,
  onStudentAuthenticated,
  onSetupCompleted,
}: LoginViewProps) {
  const [roleTab, setRoleTab] = useState<'student' | 'admin'>('student');
  const [studentCode, setStudentCode] = useState(() => readSavedValue(SAVED_STUDENT_ID_KEY));
  const [rememberStudentId, setRememberStudentId] = useState(true);
  const [adminUsername, setAdminUsername] = useState(() => readSavedValue(SAVED_ADMIN_USERNAME_KEY));
  const [rememberAdminUsername, setRememberAdminUsername] = useState(true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One-time setup state for the two authorized administrators
  const [a1Username, setA1Username] = useState('moorthi');
  const [a1FullName, setA1FullName] = useState('Master Moorthi');
  const [a1Password, setA1Password] = useState('');
  const [a2Username, setA2Username] = useState('admin2');
  const [a2FullName, setA2FullName] = useState('Co-Administrator');
  const [a2Password, setA2Password] = useState('');
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (roleTab === 'admin') {
        const cleanUsername = adminUsername.trim().toLowerCase();
        const admin = await loginAdminWithPassword(cleanUsername, password);
        writeSavedValue(SAVED_ADMIN_USERNAME_KEY, rememberAdminUsername ? cleanUsername : '');
        onAdminAuthenticated(admin);
      } else {
        const cleanStudentId = studentCode.trim().toUpperCase();
        const portalData = await loginStudentWithPassword(cleanStudentId, password);
        writeSavedValue(SAVED_STUDENT_ID_KEY, rememberStudentId ? cleanStudentId : '');
        onStudentAuthenticated(portalData);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to sign in. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupLoading(true);
    try {
      await setupInitialAdmins({
        admin1: { username: a1Username, fullName: a1FullName, password: a1Password },
        admin2: { username: a2Username, fullName: a2FullName, password: a2Password },
      });
      await onSetupCompleted();
      setRoleTab('admin');
      const cleanU1 = a1Username.trim().toLowerCase();
      setAdminUsername(cleanU1);
      writeSavedValue(SAVED_ADMIN_USERNAME_KEY, cleanU1);
      setPassword('');
    } catch (err) {
      setSetupError(getFriendlyErrorMessage(err, 'Setup failed. Check your entries.'));
    } finally {
      setSetupLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left / Top Academy Identity Panel */}
      <aside className="bg-navy-900 text-white lg:w-[44%] xl:w-[42%] px-6 py-8 sm:px-10 lg:px-12 lg:py-12 flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center gap-4">
            <AcademyLogo size="lg" className="border-white/20" />
            <div>
              <p className="text-xs font-medium tracking-wider text-slate-300">
                Attendance Management Portal
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5 leading-snug">
                {academyInfo.academyName}
              </h1>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 space-y-3 text-sm text-slate-200">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400">Chief Master</span>
              <span className="font-medium text-white">{academyInfo.masterName}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400">Contact Number</span>
              <a
                href={`tel:${academyInfo.contact}`}
                className="font-mono tabular-nums font-medium text-white hover:underline inline-flex items-center gap-1.5"
              >
                <Phone className="h-3.5 w-3.5 text-slate-300" />
                {academyInfo.contact}
              </a>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15">
            <h2 className="text-sm font-semibold text-white mb-4">
              Academy Training Schedules
            </h2>
            <div className="divide-y divide-white/10 border-y border-white/10">
              {academyInfo.classes.map((cls) => (
                <div key={cls.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <span className="font-medium text-white">{cls.name}</span>
                  <span className="font-mono tabular-nums text-xs sm:text-sm text-slate-200">
                    {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="mt-8 text-xs text-slate-400">
          Authorized access only. Students sign in with their academy-issued Student ID and password to view attendance percentages.
        </p>
      </aside>

      {/* Right / Main Sign-In Form */}
      <main className="flex-1 flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {academyInfo.needsInitialSetup ? (
            <div>
              <div className="flex items-center gap-2.5 text-navy-900 mb-2">
                <ShieldCheck className="h-5 w-5 text-navy-700" />
                <h2 className="text-xl font-bold tracking-tight">Initial Administrator Setup</h2>
              </div>
              <p className="text-sm text-slate-600 mb-6">
                Set usernames and passwords for the two authorized academy administrators. This one-time setup saves permanently and locks once submitted.
              </p>

              {setupError && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  {setupError}
                </div>
              )}

              <form onSubmit={handleInitialSetup} className="space-y-5">
                <div className="space-y-3 pb-4 border-b border-slate-200">
                  <p className="text-sm font-semibold text-navy-900">Administrator 1 (Primary)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={32}
                        value={a1Username}
                        onChange={(e) => setA1Username(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={a1FullName}
                        onChange={(e) => setA1FullName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Password (min. 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={a1Password}
                      onChange={(e) => setA1Password(e.target.value)}
                      placeholder="Enter strong password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-semibold text-navy-900">Administrator 2 (Co-Admin)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={32}
                        value={a2Username}
                        onChange={(e) => setA2Username(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={a2FullName}
                        onChange={(e) => setA2FullName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Password (min. 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={a2Password}
                      onChange={(e) => setA2Password(e.target.value)}
                      placeholder="Enter strong password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={setupLoading}
                  className="w-full py-2.5 px-4 bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  {setupLoading ? 'Saving Administrators...' : 'Save & Continue to Sign In'}
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign In</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Enter your credentials to access attendance records.
                </p>
              </div>

              {/* Role Switcher */}
              <div
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6"
                role="tablist"
                aria-label="Login account type"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={roleTab === 'student'}
                  onClick={() => {
                    setRoleTab('student');
                    setError(null);
                    setPassword('');
                  }}
                  className={`py-2 px-3 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                    roleTab === 'student'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="h-4 w-4 shrink-0" />
                  Student Login
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={roleTab === 'admin'}
                  onClick={() => {
                    setRoleTab('admin');
                    setError(null);
                    setPassword('');
                  }}
                  className={`py-2 px-3 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                    roleTab === 'admin'
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  Admin Login
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {roleTab === 'student' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="student-code-input"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Student ID
                      </label>
                      {studentCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setStudentCode('');
                            writeSavedValue(SAVED_STUDENT_ID_KEY, '');
                          }}
                          className="text-xs font-medium text-navy-700 hover:underline whitespace-nowrap"
                        >
                          Clear saved ID
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="student-code-input"
                        type="text"
                        required
                        autoComplete="username"
                        value={studentCode}
                        onChange={(e) => {
                          const next = e.target.value;
                          setStudentCode(next);
                          if (rememberStudentId) {
                            writeSavedValue(SAVED_STUDENT_ID_KEY, next.trim().toUpperCase());
                          }
                        }}
                        placeholder="e.g. KSA-2026-001"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberStudentId}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setRememberStudentId(checked);
                          writeSavedValue(
                            SAVED_STUDENT_ID_KEY,
                            checked ? studentCode.trim().toUpperCase() : ''
                          );
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                      />
                      Keep Student ID saved on this device
                    </label>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="admin-username-input"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Administrator Username
                      </label>
                      {adminUsername && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminUsername('');
                            writeSavedValue(SAVED_ADMIN_USERNAME_KEY, '');
                          }}
                          className="text-xs font-medium text-navy-700 hover:underline whitespace-nowrap"
                        >
                          Clear saved username
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="admin-username-input"
                        type="text"
                        required
                        autoComplete="username"
                        value={adminUsername}
                        onChange={(e) => {
                          const next = e.target.value;
                          setAdminUsername(next);
                          if (rememberAdminUsername) {
                            writeSavedValue(SAVED_ADMIN_USERNAME_KEY, next.trim().toLowerCase());
                          }
                        }}
                        placeholder="Enter admin username"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberAdminUsername}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setRememberAdminUsername(checked);
                          writeSavedValue(
                            SAVED_ADMIN_USERNAME_KEY,
                            checked ? adminUsername.trim().toLowerCase() : ''
                          );
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-navy-900 focus:ring-navy-700"
                      />
                      Keep administrator username saved
                    </label>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-password-input"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password-input"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700 focus:border-navy-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 rounded"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  {loading
                    ? 'Signing In...'
                    : roleTab === 'admin'
                    ? 'Sign In as Administrator'
                    : 'View My Attendance'}
                </button>
              </form>

              <p className="mt-6 text-xs text-slate-500 text-center">
                {roleTab === 'student'
                  ? `Forgot your Student ID or password? Contact Master ${academyInfo.masterName} at ${academyInfo.contact}.`
                  : 'Restricted strictly to the two authorized academy administrators.'}
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
