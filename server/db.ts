import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'academy.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slot INTEGER NOT NULL UNIQUE CHECK (slot IN (1, 2)),
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    days_json TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    age INTEGER,
    guardian_name TEXT,
    address TEXT,
    joined_date TEXT NOT NULL,
    class_id TEXT NOT NULL REFERENCES classes(id),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    password_hash TEXT NOT NULL,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    class_id TEXT NOT NULL REFERENCES classes(id),
    attendance_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent')),
    marked_by_admin_id INTEGER REFERENCES admins(id),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(student_id, class_id, attendance_date)
  );

  CREATE INDEX IF NOT EXISTS idx_students_class_active ON students(class_id, is_active);
  CREATE INDEX IF NOT EXISTS idx_attendance_class_date ON attendance(class_id, attendance_date);
  CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON attendance(student_id, attendance_date);
`);

export interface ClassRecord {
  id: string;
  name: string;
  slug: string;
  days_json: string;
  start_time: string;
  end_time: string;
  updated_at: string;
}

export interface AdminRecord {
  id: number;
  slot: 1 | 2;
  username: string;
  full_name: string;
  password_hash: string;
  token_version: number;
  created_at: string;
  updated_at: string;
}

export interface StudentRecord {
  id: number;
  student_code: string;
  full_name: string;
  mobile: string;
  age: number | null;
  guardian_name: string | null;
  address: string | null;
  joined_date: string;
  class_id: string;
  is_active: number;
  password_hash: string;
  token_version: number;
  created_at: string;
  updated_at: string;
}

export async function initializeDatabaseDefaults(): Promise<void> {
  const now = new Date().toISOString();

  const defaultClasses = [
    {
      id: 'sat-sun',
      name: 'Saturday - Sunday',
      slug: 'saturday - sunday',
      days_json: JSON.stringify([6, 0]),
      start_time: '06:30',
      end_time: '08:00',
    },
    {
      id: 'wed-fri',
      name: 'Wednesday - Friday',
      slug: 'wednesday - friday',
      days_json: JSON.stringify([3, 5]),
      start_time: '17:30',
      end_time: '19:00',
    },
    {
      id: 'thu-sun',
      name: 'Thursday - Sunday',
      slug: 'thursday - sunday',
      days_json: JSON.stringify([4, 0]),
      start_time: '18:00',
      end_time: '19:30',
    },
  ];

  const insertClass = db.prepare(`
    INSERT OR IGNORE INTO classes (id, name, slug, days_json, start_time, end_time, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const cls of defaultClasses) {
    insertClass.run(cls.id, cls.name, cls.slug, cls.days_json, cls.start_time, cls.end_time, now);
  }

  // Sync environment-configured administrator accounts if provided.
  // Configured process.env passwords always take precedence.
  const envAdmins = [
    {
      slot: 1 as const,
      username: (process.env.ADMIN1_USERNAME || 'moorthi').trim().toLowerCase(),
      password: (process.env.ADMIN1_PASSWORD || '').trim(),
      fullName: (process.env.ADMIN1_FULLNAME || 'Master Moorthi').trim(),
    },
    {
      slot: 2 as const,
      username: (process.env.ADMIN2_USERNAME || 'admin2').trim().toLowerCase(),
      password: (process.env.ADMIN2_PASSWORD || '').trim(),
      fullName: (process.env.ADMIN2_FULLNAME || 'Co-Administrator').trim(),
    },
  ];

  for (const envAdmin of envAdmins) {
    if (envAdmin.password.length >= 6 && envAdmin.username.length >= 3) {
      const hash = await hashPassword(envAdmin.password);
      const existing = db
        .prepare('SELECT id FROM admins WHERE slot = ?')
        .get(envAdmin.slot) as { id: number } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE admins
           SET username = ?, full_name = ?, password_hash = ?, updated_at = ?
           WHERE slot = ?`
        ).run(envAdmin.username, envAdmin.fullName, hash, now, envAdmin.slot);
      } else {
        db.prepare(
          `INSERT INTO admins (slot, username, full_name, password_hash, token_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        ).run(envAdmin.slot, envAdmin.username, envAdmin.fullName, hash, now, now);
      }
    }
  }
}

export function getAdminCount(): number {
  const row = db.prepare('SELECT COUNT(*) AS count FROM admins').get() as { count: number };
  return Number(row.count);
}

export function generateNextStudentCode(joinedDate?: string): string {
  const year =
    joinedDate && /^\d{4}-\d{2}-\d{2}$/.test(joinedDate)
      ? joinedDate.slice(0, 4)
      : String(new Date().getFullYear());
  const prefix = `KSA-${year}-`;

  const rows = db
    .prepare('SELECT student_code FROM students WHERE student_code LIKE ?')
    .all(`${prefix}%`) as Array<{ student_code: string }>;

  let maxNum = 0;
  for (const row of rows) {
    const suffix = row.student_code.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  const next = String(maxNum + 1).padStart(3, '0');
  return `${prefix}${next}`;
}

export interface AttendanceStats {
  presentDays: number;
  absentDays: number;
  scheduledDays: number;
  percentage: number;
}

export function calculateStudentAttendanceStats(
  studentId: number,
  classId: string,
  joinedDate: string,
  month?: string
): AttendanceStats {
  const monthFilter = month ? `${month}-%` : null;

  const scheduledRow = monthFilter
    ? (db
        .prepare(
          `SELECT COUNT(DISTINCT attendance_date) AS scheduled_days
           FROM attendance
           WHERE class_id = ?
             AND attendance_date LIKE ?
             AND (
               attendance_date >= ?
               OR EXISTS (
                 SELECT 1 FROM attendance a2
                 WHERE a2.student_id = ?
                   AND a2.class_id = attendance.class_id
                   AND a2.attendance_date = attendance.attendance_date
               )
             )`
        )
        .get(classId, monthFilter, joinedDate, studentId) as { scheduled_days: number })
    : (db
        .prepare(
          `SELECT COUNT(DISTINCT attendance_date) AS scheduled_days
           FROM attendance
           WHERE class_id = ?
             AND (
               attendance_date >= ?
               OR EXISTS (
                 SELECT 1 FROM attendance a2
                 WHERE a2.student_id = ?
                   AND a2.class_id = attendance.class_id
                   AND a2.attendance_date = attendance.attendance_date
               )
             )`
        )
        .get(classId, joinedDate, studentId) as { scheduled_days: number });

  const studentCounts = monthFilter
    ? (db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days
           FROM attendance
           WHERE student_id = ?
             AND class_id = ?
             AND attendance_date LIKE ?`
        )
        .get(studentId, classId, monthFilter) as {
        present_days: number | null;
        absent_days: number | null;
      })
    : (db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_days,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_days
           FROM attendance
           WHERE student_id = ?
             AND class_id = ?`
        )
        .get(studentId, classId) as {
        present_days: number | null;
        absent_days: number | null;
      });

  const scheduledDays = Number(scheduledRow?.scheduled_days || 0);
  const presentDays = Number(studentCounts?.present_days || 0);
  const absentDays = Number(studentCounts?.absent_days || 0);
  const percentage =
    scheduledDays > 0 ? Math.round((presentDays / scheduledDays) * 1000) / 10 : 0;

  return {
    presentDays,
    absentDays,
    scheduledDays,
    percentage,
  };
}
