import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Plus,
  Search,
  UserCheck,
  UserMinus,
  X,
  XCircle,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { formatTime12h, getFriendlyErrorMessage, getTodayLocalDate } from '../../lib/api';
import {
  createStudentRecord,
  listAdminStudents,
  resetStudentPassword,
  toggleStudentActiveStatus,
  updateStudentRecord,
} from '../../lib/firestoreAcademy';
import type { ClassSchedule, StudentRecordItem } from '../../types';

interface StudentsSectionProps {
  workspaceKey: string;
  classes: ClassSchedule[];
}

interface StudentFormState {
  fullName: string;
  mobile: string;
  age: string;
  guardianName: string;
  address: string;
  joinedDate: string;
  classId: string;
  password: string;
}

export function StudentsSection({ workspaceKey, classes }: StudentsSectionProps) {
  const [students, setStudents] = useState<StudentRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [lastCreatedCode, setLastCreatedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modals
  const [modalMode, setModalMode] = useState<'add' | 'edit' | 'reset-password' | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<StudentRecordItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((curr) => (curr === code ? null : curr));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const defaultClassId = classes[0]?.id || 'sat-sun';
  const [form, setForm] = useState<StudentFormState>({
    fullName: '',
    mobile: '',
    age: '',
    guardianName: '',
    address: '',
    joinedDate: getTodayLocalDate(),
    classId: defaultClassId,
    password: '',
  });

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listAdminStudents(workspaceKey, {
        search: search.trim() || undefined,
        classId: classFilter,
        status: statusFilter,
      });
      setStudents(list);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Unable to load students.'));
    } finally {
      setLoading(false);
    }
  }, [workspaceKey, search, classFilter, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadStudents();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadStudents]);

  const openAddModal = () => {
    setModalError(null);
    setForm({
      fullName: '',
      mobile: '',
      age: '',
      guardianName: '',
      address: '',
      joinedDate: getTodayLocalDate(),
      classId: classes[0]?.id || 'sat-sun',
      password: '',
    });
    setSelectedStudent(null);
    setModalMode('add');
  };

  const openEditModal = (student: StudentRecordItem) => {
    setModalError(null);
    setSelectedStudent(student);
    setForm({
      fullName: student.fullName,
      mobile: student.mobile,
      age: student.age !== null ? String(student.age) : '',
      guardianName: student.guardianName || '',
      address: student.address || '',
      joinedDate: student.joinedDate,
      classId: student.classId,
      password: '',
    });
    setModalMode('edit');
  };

  const openResetPasswordModal = (student: StudentRecordItem) => {
    setModalError(null);
    setSelectedStudent(student);
    setNewPasswordInput('');
    setModalMode('reset-password');
  };

  const closeModal = () => {
    setModalMode(null);
    setSelectedStudent(null);
    setModalError(null);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      if (modalMode === 'add') {
        const created = await createStudentRecord(workspaceKey, {
          fullName: form.fullName,
          mobile: form.mobile,
          age: form.age ? Number(form.age) : null,
          guardianName: form.guardianName,
          address: form.address,
          joinedDate: form.joinedDate,
          classId: form.classId,
          password: form.password,
        });
        setLastCreatedCode(created.studentCode);
        setBannerMsg(
          `Added ${created.fullName} with permanent Student ID: ${created.studentCode}`
        );
      } else if (modalMode === 'edit' && selectedStudent) {
        await updateStudentRecord(workspaceKey, selectedStudent.studentCode, {
          fullName: form.fullName,
          mobile: form.mobile,
          age: form.age ? Number(form.age) : null,
          guardianName: form.guardianName,
          address: form.address,
          joinedDate: form.joinedDate,
          classId: form.classId,
        });
        setLastCreatedCode(null);
        setBannerMsg(`Updated record for ${form.fullName} (${selectedStudent.studentCode}).`);
      }
      closeModal();
      await loadStudents();
    } catch (err) {
      setModalError(getFriendlyErrorMessage(err, 'Unable to save student.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    setModalError(null);
    setSubmitting(true);
    try {
      await resetStudentPassword(workspaceKey, selectedStudent.studentCode, newPasswordInput);
      setBannerMsg(
        `Password reset for ${selectedStudent.fullName} (${selectedStudent.studentCode}).`
      );
      closeModal();
    } catch (err) {
      setModalError(getFriendlyErrorMessage(err, 'Unable to reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (student: StudentRecordItem) => {
    setError(null);
    setBannerMsg(null);
    try {
      await toggleStudentActiveStatus(workspaceKey, student.studentCode, !student.isActive);
      setBannerMsg(
        `${student.fullName} (${student.studentCode}) has been ${
          student.isActive ? 'deactivated' : 'activated'
        }.`
      );
      await loadStudents();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to update account status.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Student Directory</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Create student accounts with auto-generated IDs, edit details, assign classes, or reset passwords.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Add Student
        </button>
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <span>{bannerMsg}</span>
          <div className="flex items-center gap-3">
            {lastCreatedCode && (
              <button
                type="button"
                onClick={() => void handleCopyCode(lastCreatedCode)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 rounded text-xs font-medium whitespace-nowrap"
              >
                {copiedCode === lastCreatedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy ID
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBannerMsg(null);
                setLastCreatedCode(null);
              }}
              className="text-emerald-700 hover:text-emerald-900 text-xs font-medium whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Student ID, name, or mobile number..."
            className="w-full pl-10 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by class schedule"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          >
            <option value="all">All Class Timings</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>

          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            {(['all', 'active', 'inactive'] as const).map((statusVal) => (
              <button
                key={statusVal}
                type="button"
                onClick={() => setStatusFilter(statusVal)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  statusFilter === statusVal
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {statusVal}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Students Table / Mobile Cards */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-base font-semibold text-slate-900">No student records found</p>
            <p className="text-sm text-slate-500 mt-1">
              {search || classFilter !== 'all' || statusFilter !== 'all'
                ? 'Try clearing or adjusting your search filters.'
                : 'Add your first student to generate a Student ID and begin tracking attendance.'}
            </p>
            {!search && classFilter === 'all' && statusFilter === 'all' && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-navy-900 hover:bg-navy-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add First Student
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Mobile</th>
                    <th className="py-3 px-4">Class Schedule</th>
                    <th className="py-3 px-4 text-right">Month / Overall</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {students.map((s) => (
                    <tr key={s.studentCode} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-navy-900 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{s.studentCode}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(s.studentCode)}
                            title="Copy Student ID"
                            aria-label={`Copy ${s.studentCode}`}
                            className="p-1 text-slate-400 hover:text-navy-900 rounded transition-colors"
                          >
                            {copiedCode === s.studentCode ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">{s.fullName}</p>
                        {(s.guardianName || s.age) && (
                          <p className="text-xs text-slate-500">
                            {s.age ? `Age ${s.age}` : ''}
                            {s.age && s.guardianName ? ' · ' : ''}
                            {s.guardianName ? `Guardian: ${s.guardianName}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {s.mobile}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{s.className}</p>
                        <p className="text-xs font-mono tabular-nums text-slate-500">
                          {s.classTiming
                            .split(' - ')
                            .map((t) => formatTime12h(t))
                            .join(' – ')}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                        <span className="font-semibold text-navy-900">
                          {s.currentMonthPercentage.toFixed(1)}%
                        </span>{' '}
                        <span className="text-slate-400">/</span>{' '}
                        <span>{s.overallPercentage.toFixed(1)}%</span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {s.isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                            <XCircle className="h-3.5 w-3.5" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Student Details"
                            className="p-2 text-slate-600 hover:text-navy-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetPasswordModal(s)}
                            title="Reset Student Password"
                            className="p-2 text-slate-600 hover:text-navy-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <KeyRound className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(s)}
                            title={s.isActive ? 'Deactivate Account' : 'Activate Account'}
                            className={`p-2 rounded-md transition-colors ${
                              s.isActive
                                ? 'text-slate-600 hover:text-red-700 hover:bg-red-50'
                                : 'text-slate-600 hover:text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {s.isActive ? (
                              <UserMinus className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="md:hidden divide-y divide-slate-200">
              {students.map((s) => (
                <div key={s.studentCode} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5">
                        <p className="font-mono tabular-nums text-xs font-semibold text-navy-900">
                          {s.studentCode}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(s.studentCode)}
                          title="Copy Student ID"
                          aria-label={`Copy ${s.studentCode}`}
                          className="p-1 text-slate-400 hover:text-navy-900 rounded"
                        >
                          {copiedCode === s.studentCode ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                      <p className="text-base font-semibold text-slate-900 mt-0.5">{s.fullName}</p>
                      <p className="text-xs text-slate-600 font-mono tabular-nums">{s.mobile}</p>
                    </div>
                    {s.isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                        <XCircle className="h-3.5 w-3.5" />
                        Inactive
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                    <span>{s.className}</span>
                    <span className="font-mono tabular-nums font-medium text-navy-900">
                      Month: {s.currentMonthPercentage.toFixed(1)}% · All:{' '}
                      {s.overallPercentage.toFixed(1)}%
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="flex-1 py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openResetPasswordModal(s)}
                      className="flex-1 py-2 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleStatus(s)}
                      className={`py-2 px-3 text-xs font-medium rounded-lg whitespace-nowrap ${
                        s.isActive
                          ? 'text-red-700 bg-red-50 hover:bg-red-100'
                          : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      }`}
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      {(modalMode === 'add' || modalMode === 'edit') && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {modalMode === 'add' ? 'Add New Student' : 'Edit Student Record'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {modalMode === 'add'
                    ? 'A unique Student ID (e.g. KSA-2026-001) will be generated automatically.'
                    : `Editing ${selectedStudent?.studentCode}`}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveStudent} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.mobile}
                    onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Age (Optional)
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={99}
                    value={form.age}
                    onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
                    placeholder="e.g. 14"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assigned Class Schedule *
                  </label>
                  <select
                    required
                    value={form.classId}
                    onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Joined Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.joinedDate}
                    onChange={(e) => setForm((f) => ({ ...f, joinedDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parent / Guardian Name (Optional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={form.guardianName}
                  onChange={(e) => setForm((f) => ({ ...f, guardianName: e.target.value }))}
                  placeholder="Enter parent or guardian name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Address / Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Residential area or notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                />
              </div>

              {modalMode === 'add' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Initial Student Password * (min. 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Set login password for student"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                  />
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  {submitting
                    ? 'Saving...'
                    : modalMode === 'add'
                    ? 'Create Student Account'
                    : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Student Password Modal */}
      {modalMode === 'reset-password' && selectedStudent && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Reset Student Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedStudent.fullName} ·{' '}
                  <span className="font-mono">{selectedStudent.studentCode}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
                {modalError}
              </div>
            )}

            <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (min. 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
                >
                  {submitting ? 'Updating...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
