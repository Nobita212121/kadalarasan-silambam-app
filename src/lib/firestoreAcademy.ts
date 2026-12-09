import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AcademyInfo,
  AdminOverviewData,
  AdminSlotInfo,
  AttendanceSessionResponse,
  AuthAdminUser,
  ClassSchedule,
  MonthlyReportRow,
  StudentDashboardData,
  StudentRecordItem,
} from '../types';
import { getCurrentLocalMonth, getTodayLocalDate } from './api';
import { OperationType, db, handleFirestoreError } from './firebase';

export const DEFAULT_ACADEMY_METADATA = {
  academyName: 'Kadalarasan Silambam Sports & Martial Arts Academy',
  masterName: 'Moorthi',
  contact: '9840161381',
};

export const DEFAULT_CLASSES: Array<{
  id: 'sat-sun' | 'wed-fri' | 'thu-sun';
  name: string;
  slug: string;
  days: number[];
  startTime: string;
  endTime: string;
}> = [
  {
    id: 'sat-sun',
    name: 'Saturday - Sunday',
    slug: 'saturday - sunday',
    days: [6, 0],
    startTime: '06:30',
    endTime: '08:00',
  },
  {
    id: 'wed-fri',
    name: 'Wednesday - Friday',
    slug: 'wednesday - friday',
    days: [3, 5],
    startTime: '17:30',
    endTime: '19:00',
  },
  {
    id: 'thu-sun',
    name: 'Thursday - Sunday',
    slug: 'thursday - sunday',
    days: [4, 0],
    startTime: '18:00',
    endTime: '19:30',
  },
];

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

export function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function generateRandomHex32(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function derivePbkdf2Hex(
  secret: string,
  saltText: string,
  iterations: number
): Promise<string> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(saltText),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return Array.from(new Uint8Array(derived))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveAdminVaultKey(username: string, password: string): Promise<string> {
  const cleanUser = username.trim().toLowerCase();
  return derivePbkdf2Hex(password, `KSA_ADMIN_V1:${cleanUser}`, 100000);
}

export async function deriveStudentPortalKey(
  studentCode: string,
  password: string
): Promise<string> {
  const cleanCode = studentCode.trim().toUpperCase();
  return derivePbkdf2Hex(password, `KSA_STUDENT_V1:${cleanCode}`, 50000);
}

// ---------------------------------------------------------------------------
// Public Academy Info, Setup Status & Class Schedules
// ---------------------------------------------------------------------------
export async function fetchPublicAcademyInfo(): Promise<AcademyInfo> {
  let needsInitialSetup = true;
  try {
    const setupSnap = await getDoc(doc(db, 'academy', 'passwordSetup'));
    needsInitialSetup = !setupSnap.exists() || setupSnap.data()?.initialized !== true;
  } catch {
    needsInitialSetup = true;
  }

  let infoData = DEFAULT_ACADEMY_METADATA;
  try {
    const infoSnap = await getDoc(doc(db, 'academy', 'info'));
    if (infoSnap.exists()) {
      const d = infoSnap.data();
      infoData = {
        academyName: String(d.academyName || DEFAULT_ACADEMY_METADATA.academyName),
        masterName: String(d.masterName || DEFAULT_ACADEMY_METADATA.masterName),
        contact: String(d.contact || DEFAULT_ACADEMY_METADATA.contact),
      };
    }
  } catch {
    // Fallback to default academy metadata
  }

  const classMap = new Map<string, ClassSchedule>();
  for (const def of DEFAULT_CLASSES) {
    classMap.set(def.id, { ...def, updatedAt: new Date().toISOString() });
  }

  try {
    const snap = await getDocs(query(collection(db, 'classes'), limit(10)));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      classMap.set(docSnap.id, {
        id: String(d.id || docSnap.id),
        name: String(d.name || ''),
        slug: String(d.slug || ''),
        days: Array.isArray(d.days) ? (d.days as number[]) : [],
        startTime: String(d.startTime || '06:30'),
        endTime: String(d.endTime || '08:00'),
        updatedAt: timestampToIso(d.updatedAt),
      });
    });
  } catch {
    // Fallback to defaults if classes not seeded yet
  }

  const orderedClasses = DEFAULT_CLASSES.map((def) => classMap.get(def.id)!);
  return {
    ...infoData,
    needsInitialSetup,
    classes: orderedClasses,
  };
}

// ---------------------------------------------------------------------------
// One-Time Initial Setup for the Two Authorized Administrators
// ---------------------------------------------------------------------------
export async function setupInitialAdmins(input: {
  admin1: { username: string; fullName: string; password: string };
  admin2: { username: string; fullName: string; password: string };
}): Promise<void> {
  const u1 = input.admin1.username.trim().toLowerCase();
  const n1 = input.admin1.fullName.trim();
  const p1 = input.admin1.password;

  const u2 = input.admin2.username.trim().toLowerCase();
  const n2 = input.admin2.fullName.trim();
  const p2 = input.admin2.password;

  if (!/^[a-z0-9._-]{3,32}$/.test(u1) || !/^[a-z0-9._-]{3,32}$/.test(u2)) {
    throw new Error(
      'Admin usernames must be 3–32 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (u1 === u2) {
    throw new Error('Administrator 1 and Administrator 2 must have different usernames.');
  }
  if (!n1 || n1.length > 80 || !n2 || n2.length > 80) {
    throw new Error('Both administrator names are required (max 80 characters).');
  }
  if (p1.length < 8 || p2.length < 8) {
    throw new Error('Both administrator passwords must be at least 8 characters.');
  }

  const workspaceKey = generateRandomHex32();
  const [vaultKey1, vaultKey2] = await Promise.all([
    deriveAdminVaultKey(u1, p1),
    deriveAdminVaultKey(u2, p2),
  ]);

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'passwordSetup'), {
    initialized: true,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'academy', 'workspaceRef'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'academy', 'info'), {
    ...DEFAULT_ACADEMY_METADATA,
    updatedAt: serverTimestamp(),
  });

  for (const def of DEFAULT_CLASSES) {
    batch.set(doc(db, 'classes', def.id), {
      ...def,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'adminVaults', vaultKey1), {
    slot: 1,
    username: u1,
    fullName: n1,
    workspaceKey,
    isActive: true,
    revokedByWorkspaceKey: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'adminVaults', vaultKey2), {
    slot: 2,
    username: u2,
    fullName: n2,
    workspaceKey,
    isActive: true,
    revokedByWorkspaceKey: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'workspaces', workspaceKey, 'admins', 'slot_1'), {
    slot: 1,
    username: u1,
    fullName: n1,
    vaultKey: vaultKey1,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'workspaces', workspaceKey, 'admins', 'slot_2'), {
    slot: 2,
    username: u2,
    fullName: n2,
    vaultKey: vaultKey2,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'academy/passwordSetup');
  }
}

// ---------------------------------------------------------------------------
// Password-Only Login (Admin & Student)
// ---------------------------------------------------------------------------
export async function loginAdminWithPassword(
  usernameInput: string,
  password: string
): Promise<AuthAdminUser> {
  const cleanUsername = usernameInput.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(cleanUsername) || !password) {
    throw new Error('Please enter a valid administrator username and password.');
  }

  const vaultKey = await deriveAdminVaultKey(cleanUsername, password);
  try {
    const snap = await getDoc(doc(db, 'adminVaults', vaultKey));
    if (!snap.exists()) {
      throw new Error('Invalid administrator username or password.');
    }
    const d = snap.data();
    if (!d.isActive || typeof d.workspaceKey !== 'string') {
      throw new Error('Invalid administrator username or password.');
    }
    return {
      role: 'admin',
      slot: Number(d.slot) === 2 ? 2 : 1,
      username: String(d.username || cleanUsername),
      fullName: String(d.fullName || 'Administrator'),
      workspaceKey: String(d.workspaceKey),
      vaultKey,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Invalid administrator')) {
      throw err;
    }
    throw new Error('Invalid administrator username or password.');
  }
}

function portalDocToDashboardData(d: Record<string, unknown>): StudentDashboardData {
  const activeMonth = getCurrentLocalMonth();
  const isSameMonth = String(d.currentMonth || '') === activeMonth;
  return {
    student: {
      studentCode: String(d.studentCode || ''),
      fullName: String(d.fullName || ''),
      classSchedule: {
        name: String(d.className || ''),
        startTime: String(d.startTime || '06:30'),
        endTime: String(d.endTime || '08:00'),
      },
      currentMonth: {
        month: activeMonth,
        label: formatMonthLabel(activeMonth),
        percentage: isSameMonth ? Number(d.currentMonthPercentage || 0) : 0,
        presentDays: isSameMonth ? Number(d.currentMonthPresentDays || 0) : 0,
        scheduledDays: isSameMonth ? Number(d.currentMonthScheduledDays || 0) : 0,
      },
      overall: {
        percentage: Number(d.overallPercentage || 0),
        presentDays: Number(d.overallPresentDays || 0),
        scheduledDays: Number(d.overallScheduledDays || 0),
      },
    },
    academy: DEFAULT_ACADEMY_METADATA,
  };
}

export async function loginStudentWithPassword(
  studentCodeInput: string,
  password: string
): Promise<StudentDashboardData> {
  const cleanCode = studentCodeInput.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,32}$/.test(cleanCode) || !password) {
    throw new Error('Please enter a valid Student ID and password.');
  }

  const portalKey = await deriveStudentPortalKey(cleanCode, password);
  try {
    const snap = await getDoc(doc(db, 'studentPortals', portalKey));
    if (!snap.exists()) {
      throw new Error(
        `Invalid Student ID or password, or your account is deactivated. Contact Master ${DEFAULT_ACADEMY_METADATA.masterName} (${DEFAULT_ACADEMY_METADATA.contact}).`
      );
    }
    const data = snap.data() as Record<string, unknown>;
    if (data.isActive !== true) {
      throw new Error(
        `Your student account is deactivated. Contact Master ${DEFAULT_ACADEMY_METADATA.masterName} (${DEFAULT_ACADEMY_METADATA.contact}).`
      );
    }
    return portalDocToDashboardData(data);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Invalid Student ID') || err.message.includes('deactivated'))
    ) {
      throw err;
    }
    throw new Error(
      `Invalid Student ID or password, or your account is deactivated. Contact Master ${DEFAULT_ACADEMY_METADATA.masterName} (${DEFAULT_ACADEMY_METADATA.contact}).`
    );
  }
}

// ---------------------------------------------------------------------------
// Admin Slots & Password Rotation
// ---------------------------------------------------------------------------
export async function listAdminSlots(workspaceKey: string): Promise<AdminSlotInfo[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceKey, 'admins'), limit(5))
    );
    const list: AdminSlotInfo[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      list.push({
        slot: Number(d.slot) === 2 ? 2 : 1,
        username: String(d.username || ''),
        fullName: String(d.fullName || ''),
        updatedAt: timestampToIso(d.updatedAt),
      });
    });
    list.sort((a, b) => a.slot - b.slot);
    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceKey}/admins`);
  }
}

export async function changeOwnAdminPassword(
  currentUser: AuthAdminUser,
  currentPassword: string,
  newPassword: string
): Promise<AuthAdminUser> {
  if (!currentPassword) {
    throw new Error('Current password is required.');
  }
  if (newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters.');
  }
  if (newPassword === currentPassword) {
    throw new Error('New password must be different from your current password.');
  }

  const verifiedCurrentKey = await deriveAdminVaultKey(currentUser.username, currentPassword);
  if (verifiedCurrentKey !== currentUser.vaultKey) {
    throw new Error('Current password is incorrect.');
  }

  const newVaultKey = await deriveAdminVaultKey(currentUser.username, newPassword);
  const slotId = currentUser.slot === 2 ? 'slot_2' : 'slot_1';

  const batch = writeBatch(db);
  batch.set(doc(db, 'adminVaults', newVaultKey), {
    slot: currentUser.slot,
    username: currentUser.username,
    fullName: currentUser.fullName,
    workspaceKey: currentUser.workspaceKey,
    isActive: true,
    revokedByWorkspaceKey: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'adminVaults', currentUser.vaultKey), {
    isActive: false,
    revokedByWorkspaceKey: currentUser.workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'workspaces', currentUser.workspaceKey, 'admins', slotId), {
    slot: currentUser.slot,
    username: currentUser.username,
    fullName: currentUser.fullName,
    vaultKey: newVaultKey,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      ...currentUser,
      vaultKey: newVaultKey,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `adminVaults/${newVaultKey}`);
  }
}

// ---------------------------------------------------------------------------
// Internal Data Loaders & Attendance Math
// ---------------------------------------------------------------------------
interface RawStudentDoc {
  studentCode: string;
  fullName: string;
  mobile: string;
  age: number | null;
  guardianName: string | null;
  address: string | null;
  joinedDate: string;
  classId: string;
  isActive: boolean;
  portalKey: string;
  createdAt: Timestamp | string;
  updatedAt: Timestamp | string;
}

interface RawAttendanceDoc {
  studentCode: string;
  classId: string;
  attendanceDate: string;
  status: 'present' | 'absent';
  updatedAt: Timestamp | string;
}

async function loadClassesMap(): Promise<Map<string, ClassSchedule>> {
  const info = await fetchPublicAcademyInfo();
  const map = new Map<string, ClassSchedule>();
  for (const cls of info.classes) {
    map.set(cls.id, cls);
  }
  return map;
}

async function loadAllStudents(workspaceKey: string): Promise<RawStudentDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'workspaces', workspaceKey, 'students'), limit(1000))
    );
    const rows: RawStudentDoc[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        studentCode: String(d.studentCode || docSnap.id),
        fullName: String(d.fullName || ''),
        mobile: String(d.mobile || ''),
        age: typeof d.age === 'number' ? d.age : null,
        guardianName: typeof d.guardianName === 'string' ? d.guardianName : null,
        address: typeof d.address === 'string' ? d.address : null,
        joinedDate: String(d.joinedDate || getTodayLocalDate()),
        classId: String(d.classId || 'sat-sun'),
        isActive: Boolean(d.isActive),
        portalKey: String(d.portalKey || ''),
        createdAt: d.createdAt as Timestamp | string,
        updatedAt: d.updatedAt as Timestamp | string,
      });
    });
    rows.sort((a, b) => b.studentCode.localeCompare(a.studentCode));
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceKey}/students`);
  }
}

async function loadAttendanceDocs(
  workspaceKey: string,
  classId?: string
): Promise<RawAttendanceDoc[]> {
  try {
    const baseCol = collection(db, 'workspaces', workspaceKey, 'attendance');
    const q = classId
      ? query(baseCol, where('classId', '==', classId), limit(5000))
      : query(baseCol, limit(5000));
    const snap = await getDocs(q);
    const rows: RawAttendanceDoc[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        studentCode: String(d.studentCode || ''),
        classId: String(d.classId || ''),
        attendanceDate: String(d.attendanceDate || ''),
        status: d.status === 'present' ? 'present' : 'absent',
        updatedAt: d.updatedAt as Timestamp | string,
      });
    });
    return rows;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceKey}/attendance`);
  }
}

function computeStudentStatsFromDocs(
  studentCode: string,
  classId: string,
  joinedDate: string,
  attendanceDocs: RawAttendanceDoc[],
  month?: string
): { presentDays: number; absentDays: number; scheduledDays: number; percentage: number } {
  const classDocs = attendanceDocs.filter(
    (a) => a.classId === classId && (!month || a.attendanceDate.startsWith(`${month}-`))
  );

  const studentDatesSet = new Set<string>();
  let presentDays = 0;
  let absentDays = 0;

  for (const a of classDocs) {
    if (a.studentCode === studentCode) {
      studentDatesSet.add(a.attendanceDate);
      if (a.status === 'present') presentDays += 1;
      else absentDays += 1;
    }
  }

  const scheduledDates = new Set<string>();
  for (const a of classDocs) {
    if (a.attendanceDate >= joinedDate || studentDatesSet.has(a.attendanceDate)) {
      scheduledDates.add(a.attendanceDate);
    }
  }

  const scheduledDays = scheduledDates.size;
  const percentage = scheduledDays > 0 ? Math.round((presentDays / scheduledDays) * 1000) / 10 : 0;
  return { presentDays, absentDays, scheduledDays, percentage };
}

async function syncStudentPortalsForClass(
  workspaceKey: string,
  classId: string
): Promise<void> {
  const classesMap = await loadClassesMap();
  const cls = classesMap.get(classId);
  if (!cls) return;

  const studentsSnap = await getDocs(
    query(
      collection(db, 'workspaces', workspaceKey, 'students'),
      where('classId', '==', classId),
      limit(1000)
    )
  );
  if (studentsSnap.empty) return;

  const attendanceDocs = await loadAttendanceDocs(workspaceKey, classId);
  const currentMonth = getCurrentLocalMonth();
  const currentMonthLabel = formatMonthLabel(currentMonth);

  const docs = studentsSnap.docs;
  const chunkSize = 400;
  for (let i = 0; i < docs.length; i += chunkSize) {
    const slice = docs.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    batch.set(doc(db, 'academy', 'adminSync'), {
      workspaceKey,
      updatedAt: serverTimestamp(),
    });

    for (const stDoc of slice) {
      const st = stDoc.data();
      const studentCode = String(st.studentCode || stDoc.id);
      const portalKey = String(st.portalKey || '');
      if (!portalKey) continue;
      const joinedDate = String(st.joinedDate || getTodayLocalDate());

      const monthly = computeStudentStatsFromDocs(
        studentCode,
        classId,
        joinedDate,
        attendanceDocs,
        currentMonth
      );
      const overall = computeStudentStatsFromDocs(
        studentCode,
        classId,
        joinedDate,
        attendanceDocs
      );

      batch.update(doc(db, 'studentPortals', portalKey), {
        fullName: String(st.fullName || ''),
        classId,
        className: cls.name,
        startTime: cls.startTime,
        endTime: cls.endTime,
        isActive: Boolean(st.isActive),
        currentMonth,
        currentMonthLabel,
        currentMonthPresentDays: monthly.presentDays,
        currentMonthScheduledDays: monthly.scheduledDays,
        currentMonthPercentage: monthly.percentage,
        overallPresentDays: overall.presentDays,
        overallScheduledDays: overall.scheduledDays,
        overallPercentage: overall.percentage,
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'studentPortals');
    }
  }
}

// ---------------------------------------------------------------------------
// Admin Class Schedules
// ---------------------------------------------------------------------------
export async function listAdminClasses(): Promise<ClassSchedule[]> {
  const info = await fetchPublicAcademyInfo();
  return info.classes;
}

export async function updateClassTiming(
  workspaceKey: string,
  classId: string,
  startTime: string,
  endTime: string
): Promise<void> {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) {
    throw new Error('Valid 24-hour start and end times (HH:MM) are required.');
  }
  if (startTime >= endTime) {
    throw new Error('End time must be later than start time.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'classes', classId), {
    startTime,
    endTime,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await syncStudentPortalsForClass(workspaceKey, classId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classes/${classId}`);
  }
}

// ---------------------------------------------------------------------------
// Admin Student Management
// ---------------------------------------------------------------------------
export async function listAdminStudents(
  workspaceKey: string,
  filters: {
    search?: string;
    classId?: string;
    status?: 'all' | 'active' | 'inactive';
  }
): Promise<StudentRecordItem[]> {
  const [classesMap, students, attendanceDocs] = await Promise.all([
    loadClassesMap(),
    loadAllStudents(workspaceKey),
    loadAttendanceDocs(workspaceKey),
  ]);

  const currentMonth = getCurrentLocalMonth();
  const q = (filters.search || '').trim().toLowerCase();

  return students
    .filter((s) => {
      if (filters.classId && filters.classId !== 'all' && s.classId !== filters.classId) {
        return false;
      }
      if (filters.status === 'active' && !s.isActive) return false;
      if (filters.status === 'inactive' && s.isActive) return false;
      if (q) {
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.mobile.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .map((s) => {
      const cls = classesMap.get(s.classId);
      const monthly = computeStudentStatsFromDocs(
        s.studentCode,
        s.classId,
        s.joinedDate,
        attendanceDocs,
        currentMonth
      );
      const overall = computeStudentStatsFromDocs(
        s.studentCode,
        s.classId,
        s.joinedDate,
        attendanceDocs
      );
      return {
        studentCode: s.studentCode,
        fullName: s.fullName,
        mobile: s.mobile,
        age: s.age,
        guardianName: s.guardianName,
        address: s.address,
        joinedDate: s.joinedDate,
        classId: s.classId,
        className: cls?.name || s.classId,
        classTiming: cls ? `${cls.startTime} - ${cls.endTime}` : '06:30 - 08:00',
        isActive: s.isActive,
        createdAt: timestampToIso(s.createdAt),
        updatedAt: timestampToIso(s.updatedAt),
        currentMonthPercentage: monthly.percentage,
        overallPercentage: overall.percentage,
      };
    });
}

export async function createStudentRecord(
  workspaceKey: string,
  input: {
    fullName: string;
    mobile: string;
    age: number | null;
    guardianName: string;
    address: string;
    joinedDate: string;
    classId: string;
    password: string;
  }
): Promise<{ studentCode: string; fullName: string }> {
  const fullName = input.fullName.trim();
  const mobile = input.mobile.trim();
  const joinedDate = input.joinedDate.trim() || getTodayLocalDate();
  const classId = input.classId.trim();
  const guardianName = input.guardianName.trim() || null;
  const address = input.address.trim() || null;

  if (!fullName || fullName.length > 100) {
    throw new Error('Student full name is required (max 100 characters).');
  }
  if (!/^[0-9+\-\s]{7,18}$/.test(mobile)) {
    throw new Error('Please enter a valid mobile number (7–18 digits).');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joinedDate)) {
    throw new Error('Joined date must be in YYYY-MM-DD format.');
  }
  if (input.age !== null && (!Number.isInteger(input.age) || input.age < 3 || input.age > 99)) {
    throw new Error('Age must be a whole number between 3 and 99.');
  }
  if (input.password.length < 6) {
    throw new Error('Initial student password must be at least 6 characters.');
  }

  const classesMap = await loadClassesMap();
  const cls = classesMap.get(classId);
  if (!cls) {
    throw new Error('Please select a valid class timing.');
  }

  const year = joinedDate.slice(0, 4);
  const prefix = `KSA-${year}-`;
  const existingStudents = await loadAllStudents(workspaceKey);
  let maxNum = 0;
  for (const s of existingStudents) {
    if (s.studentCode.startsWith(prefix)) {
      const n = Number.parseInt(s.studentCode.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const studentCode = `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  const portalKey = await deriveStudentPortalKey(studentCode, input.password);
  const currentMonth = getCurrentLocalMonth();
  const currentMonthLabel = formatMonthLabel(currentMonth);

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'workspaces', workspaceKey, 'students', studentCode), {
    studentCode,
    fullName,
    mobile,
    age: input.age,
    guardianName,
    address,
    joinedDate,
    classId,
    isActive: true,
    portalKey,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'studentPortals', portalKey), {
    studentCode,
    fullName,
    classId,
    className: cls.name,
    startTime: cls.startTime,
    endTime: cls.endTime,
    isActive: true,
    currentMonth,
    currentMonthLabel,
    currentMonthPresentDays: 0,
    currentMonthScheduledDays: 0,
    currentMonthPercentage: 0,
    overallPresentDays: 0,
    overallScheduledDays: 0,
    overallPercentage: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { studentCode, fullName };
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `workspaces/${workspaceKey}/students/${studentCode}`
    );
  }
}

export async function updateStudentRecord(
  workspaceKey: string,
  studentCode: string,
  input: {
    fullName: string;
    mobile: string;
    age: number | null;
    guardianName: string;
    address: string;
    joinedDate: string;
    classId: string;
  }
): Promise<void> {
  const fullName = input.fullName.trim();
  const mobile = input.mobile.trim();
  const joinedDate = input.joinedDate.trim();
  const classId = input.classId.trim();
  const guardianName = input.guardianName.trim() || null;
  const address = input.address.trim() || null;

  if (!fullName || fullName.length > 100) {
    throw new Error('Student full name is required (max 100 characters).');
  }
  if (!/^[0-9+\-\s]{7,18}$/.test(mobile)) {
    throw new Error('Please enter a valid mobile number (7–18 digits).');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joinedDate)) {
    throw new Error('Joined date must be in YYYY-MM-DD format.');
  }
  if (input.age !== null && (!Number.isInteger(input.age) || input.age < 3 || input.age > 99)) {
    throw new Error('Age must be a whole number between 3 and 99.');
  }

  const classesMap = await loadClassesMap();
  const cls = classesMap.get(classId);
  if (!cls) {
    throw new Error('Please select a valid class timing.');
  }

  const studentRef = doc(db, 'workspaces', workspaceKey, 'students', studentCode);
  const studentSnap = await getDoc(studentRef);
  if (!studentSnap.exists()) {
    throw new Error('Student record not found.');
  }
  const portalKey = String(studentSnap.data().portalKey || '');

  const attendanceDocs = await loadAttendanceDocs(workspaceKey, classId);
  const currentMonth = getCurrentLocalMonth();
  const currentMonthLabel = formatMonthLabel(currentMonth);
  const monthly = computeStudentStatsFromDocs(
    studentCode,
    classId,
    joinedDate,
    attendanceDocs,
    currentMonth
  );
  const overall = computeStudentStatsFromDocs(
    studentCode,
    classId,
    joinedDate,
    attendanceDocs
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.update(studentRef, {
    fullName,
    mobile,
    age: input.age,
    guardianName,
    address,
    joinedDate,
    classId,
    updatedAt: serverTimestamp(),
  });
  if (portalKey) {
    batch.update(doc(db, 'studentPortals', portalKey), {
      fullName,
      classId,
      className: cls.name,
      startTime: cls.startTime,
      endTime: cls.endTime,
      currentMonth,
      currentMonthLabel,
      currentMonthPresentDays: monthly.presentDays,
      currentMonthScheduledDays: monthly.scheduledDays,
      currentMonthPercentage: monthly.percentage,
      overallPresentDays: overall.presentDays,
      overallScheduledDays: overall.scheduledDays,
      overallPercentage: overall.percentage,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `workspaces/${workspaceKey}/students/${studentCode}`
    );
  }
}

export async function toggleStudentActiveStatus(
  workspaceKey: string,
  studentCode: string,
  isActive: boolean
): Promise<void> {
  const studentRef = doc(db, 'workspaces', workspaceKey, 'students', studentCode);
  const studentSnap = await getDoc(studentRef);
  if (!studentSnap.exists()) {
    throw new Error('Student record not found.');
  }
  const portalKey = String(studentSnap.data().portalKey || '');

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  batch.update(studentRef, {
    isActive,
    updatedAt: serverTimestamp(),
  });
  if (portalKey) {
    batch.update(doc(db, 'studentPortals', portalKey), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `workspaces/${workspaceKey}/students/${studentCode}`
    );
  }
}

export async function resetStudentPassword(
  workspaceKey: string,
  studentCode: string,
  newPassword: string
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  const studentRef = doc(db, 'workspaces', workspaceKey, 'students', studentCode);
  const studentSnap = await getDoc(studentRef);
  if (!studentSnap.exists()) {
    throw new Error('Student record not found.');
  }

  const st = studentSnap.data();
  const oldPortalKey = String(st.portalKey || '');
  const newPortalKey = await deriveStudentPortalKey(studentCode, newPassword);
  if (newPortalKey === oldPortalKey) {
    throw new Error('Please choose a different password than the current one.');
  }

  const classId = String(st.classId || 'sat-sun');
  const joinedDate = String(st.joinedDate || getTodayLocalDate());
  const [classesMap, attendanceDocs] = await Promise.all([
    loadClassesMap(),
    loadAttendanceDocs(workspaceKey, classId),
  ]);
  const cls = classesMap.get(classId);
  const currentMonth = getCurrentLocalMonth();
  const currentMonthLabel = formatMonthLabel(currentMonth);
  const monthly = computeStudentStatsFromDocs(
    studentCode,
    classId,
    joinedDate,
    attendanceDocs,
    currentMonth
  );
  const overall = computeStudentStatsFromDocs(
    studentCode,
    classId,
    joinedDate,
    attendanceDocs
  );

  const batch = writeBatch(db);
  batch.set(doc(db, 'academy', 'adminSync'), {
    workspaceKey,
    updatedAt: serverTimestamp(),
  });
  if (oldPortalKey) {
    batch.update(doc(db, 'studentPortals', oldPortalKey), {
      isActive: false,
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'studentPortals', newPortalKey), {
    studentCode,
    fullName: String(st.fullName || ''),
    classId,
    className: cls?.name || classId,
    startTime: cls?.startTime || '06:30',
    endTime: cls?.endTime || '08:00',
    isActive: Boolean(st.isActive),
    currentMonth,
    currentMonthLabel,
    currentMonthPresentDays: monthly.presentDays,
    currentMonthScheduledDays: monthly.scheduledDays,
    currentMonthPercentage: monthly.percentage,
    overallPresentDays: overall.presentDays,
    overallScheduledDays: overall.scheduledDays,
    overallPercentage: overall.percentage,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(studentRef, {
    portalKey: newPortalKey,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `studentPortals/${newPortalKey}`);
  }
}

// ---------------------------------------------------------------------------
// Attendance Session Marking & Reports
// ---------------------------------------------------------------------------
export async function fetchAttendanceSession(
  workspaceKey: string,
  classId: string,
  date: string
): Promise<AttendanceSessionResponse> {
  const classesMap = await loadClassesMap();
  const cls = classesMap.get(classId);
  if (!cls) {
    throw new Error('Class schedule not found.');
  }

  const [y, m, d] = date.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const isScheduledWeekday = cls.days.includes(dayOfWeek);

  const [studentsSnap, attendanceSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'workspaces', workspaceKey, 'students'),
        where('classId', '==', classId),
        where('isActive', '==', true),
        limit(500)
      )
    ),
    getDocs(
      query(
        collection(db, 'workspaces', workspaceKey, 'attendance'),
        where('classId', '==', classId),
        where('attendanceDate', '==', date),
        limit(500)
      )
    ),
  ]);

  const attByStudent = new Map<string, { status: 'present' | 'absent'; markedAt: string }>();
  attendanceSnap.forEach((docSnap) => {
    const data = docSnap.data();
    attByStudent.set(String(data.studentCode), {
      status: data.status === 'present' ? 'present' : 'absent',
      markedAt: timestampToIso(data.updatedAt),
    });
  });

  const roster = studentsSnap.docs
    .map((docSnap) => {
      const s = docSnap.data();
      const studentCode = String(s.studentCode || docSnap.id);
      const rec = attByStudent.get(studentCode);
      return {
        studentCode,
        fullName: String(s.fullName || ''),
        mobile: String(s.mobile || ''),
        joinedDate: String(s.joinedDate || date),
        isMarked: Boolean(rec),
        status: rec ? rec.status : null,
        markedAt: rec ? rec.markedAt : null,
      };
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  let presentCount = 0;
  let absentCount = 0;
  let markedCount = 0;
  for (const r of roster) {
    if (r.status === 'present') {
      presentCount += 1;
      markedCount += 1;
    } else if (r.status === 'absent') {
      absentCount += 1;
      markedCount += 1;
    }
  }

  return {
    classSchedule: cls,
    date,
    isScheduledWeekday,
    summary: {
      totalActiveStudents: roster.length,
      markedCount,
      presentCount,
      absentCount,
    },
    roster,
  };
}

export async function saveAttendanceSession(
  admin: AuthAdminUser,
  classId: string,
  date: string,
  records: Array<{ studentCode: string; status: 'present' | 'absent' }>
): Promise<number> {
  if (!records.length) {
    throw new Error('Mark at least one student Present or Absent before saving.');
  }

  const existingSnap = await getDocs(
    query(
      collection(db, 'workspaces', admin.workspaceKey, 'attendance'),
      where('classId', '==', classId),
      where('attendanceDate', '==', date),
      limit(500)
    )
  );
  const existingIds = new Set<string>();
  existingSnap.forEach((docSnap) => existingIds.add(docSnap.id));

  const batch = writeBatch(db);
  for (const item of records) {
    const recordId = `${classId}_${date}_${item.studentCode}`;
    const ref = doc(db, 'workspaces', admin.workspaceKey, 'attendance', recordId);
    if (existingIds.has(recordId)) {
      batch.update(ref, {
        status: item.status,
        markedByUsername: admin.username,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        studentCode: item.studentCode,
        classId,
        attendanceDate: date,
        status: item.status,
        markedByUsername: admin.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    await syncStudentPortalsForClass(admin.workspaceKey, classId);
    return records.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${admin.workspaceKey}/attendance`);
  }
}

export async function fetchAdminOverview(
  workspaceKey: string,
  month: string
): Promise<AdminOverviewData> {
  const [classesMap, students, attendanceDocs] = await Promise.all([
    loadClassesMap(),
    loadAllStudents(workspaceKey),
    loadAttendanceDocs(workspaceKey),
  ]);

  const today = getTodayLocalDate();
  const activeStudents = students.filter((s) => s.isActive).length;
  const inactiveStudents = students.length - activeStudents;

  const classesList = Array.from(classesMap.values()).map((cls) => {
    const classStudents = students.filter((s) => s.classId === cls.id);
    const classActive = classStudents.filter((s) => s.isActive).length;

    const todayDocs = attendanceDocs.filter(
      (a) => a.classId === cls.id && a.attendanceDate === today
    );
    const todayPresent = todayDocs.filter((a) => a.status === 'present').length;
    const todayAbsent = todayDocs.length - todayPresent;

    const monthDocs = attendanceDocs.filter(
      (a) => a.classId === cls.id && a.attendanceDate.startsWith(`${month}-`)
    );
    const sessionsHeld = new Set(monthDocs.map((a) => a.attendanceDate)).size;
    const monthPresent = monthDocs.filter((a) => a.status === 'present').length;
    const monthAbsent = monthDocs.length - monthPresent;

    return {
      ...cls,
      totalStudents: classStudents.length,
      activeStudents: classActive,
      today: {
        marked: todayDocs.length,
        present: todayPresent,
        absent: todayAbsent,
        percentage:
          todayDocs.length > 0 ? Math.round((todayPresent / todayDocs.length) * 1000) / 10 : 0,
      },
      monthly: {
        sessionsHeld,
        totalEntries: monthDocs.length,
        present: monthPresent,
        absent: monthAbsent,
        percentage:
          monthDocs.length > 0 ? Math.round((monthPresent / monthDocs.length) * 1000) / 10 : 0,
      },
    };
  });

  const todaySummary = classesList.reduce(
    (acc, c) => {
      acc.marked += c.today.marked;
      acc.present += c.today.present;
      acc.absent += c.today.absent;
      return acc;
    },
    { marked: 0, present: 0, absent: 0 }
  );

  const monthlySummary = classesList.reduce(
    (acc, c) => {
      acc.sessionsHeld += c.monthly.sessionsHeld;
      acc.totalEntries += c.monthly.totalEntries;
      acc.present += c.monthly.present;
      acc.absent += c.monthly.absent;
      return acc;
    },
    { sessionsHeld: 0, totalEntries: 0, present: 0, absent: 0 }
  );

  return {
    month,
    monthLabel: formatMonthLabel(month),
    todayDate: today,
    students: {
      total: students.length,
      active: activeStudents,
      inactive: inactiveStudents,
    },
    todaySummary: {
      ...todaySummary,
      percentage:
        todaySummary.marked > 0
          ? Math.round((todaySummary.present / todaySummary.marked) * 1000) / 10
          : 0,
    },
    monthlySummary: {
      ...monthlySummary,
      percentage:
        monthlySummary.totalEntries > 0
          ? Math.round((monthlySummary.present / monthlySummary.totalEntries) * 1000) / 10
          : 0,
    },
    classes: classesList,
  };
}

export async function fetchMonthlyReport(
  workspaceKey: string,
  month: string,
  classId: string
): Promise<{ month: string; monthLabel: string; rows: MonthlyReportRow[] }> {
  const [classesMap, students, attendanceDocs] = await Promise.all([
    loadClassesMap(),
    loadAllStudents(workspaceKey),
    loadAttendanceDocs(workspaceKey, classId !== 'all' ? classId : undefined),
  ]);

  const classOrder = new Map<string, number>([
    ['sat-sun', 0],
    ['wed-fri', 1],
    ['thu-sun', 2],
  ]);

  const rows = students
    .filter((s) => classId === 'all' || s.classId === classId)
    .sort((a, b) => {
      const orderDiff = (classOrder.get(a.classId) ?? 9) - (classOrder.get(b.classId) ?? 9);
      return orderDiff !== 0 ? orderDiff : a.fullName.localeCompare(b.fullName);
    })
    .map((s) => {
      const cls = classesMap.get(s.classId);
      const monthly = computeStudentStatsFromDocs(
        s.studentCode,
        s.classId,
        s.joinedDate,
        attendanceDocs,
        month
      );
      const overall = computeStudentStatsFromDocs(
        s.studentCode,
        s.classId,
        s.joinedDate,
        attendanceDocs
      );
      return {
        studentCode: s.studentCode,
        fullName: s.fullName,
        mobile: s.mobile,
        classId: s.classId,
        className: cls?.name || s.classId,
        classTiming: cls ? `${cls.startTime} - ${cls.endTime}` : '06:30 - 08:00',
        isActive: s.isActive,
        monthly,
        overall,
      };
    });

  return {
    month,
    monthLabel: formatMonthLabel(month),
    rows,
  };
}
