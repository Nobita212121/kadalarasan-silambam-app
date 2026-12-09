import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  hashPassword,
  recordFailedLogin,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.ts';
import {
  calculateStudentAttendanceStats,
  db,
  generateNextStudentCode,
  getAdminCount,
} from './db.ts';
import type { AdminRecord, ClassRecord, StudentRecord } from './db.ts';

interface AuthenticatedUser {
  id: number;
  role: 'admin' | 'student';
  slot?: 1 | 2;
  username?: string;
  studentCode?: string;
  fullName: string;
  classId?: string;
}

interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

const ACADEMY_INFO = {
  academyName: 'Kadalarasan Silambam Sports & Martial Arts Academy',
  masterName: 'Moorthi',
  contact: '9840161381',
};

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentMonthString(): string {
  return getTodayDateString().slice(0, 7);
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidMonthString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) {
    return false;
  }
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function formatClassRow(row: ClassRecord) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    days: JSON.parse(row.days_json) as number[],
    startTime: row.start_time,
    endTime: row.end_time,
    updatedAt: row.updated_at,
  };
}

function formatMonthLabel(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  if (payload.role === 'admin') {
    const admin = db
      .prepare('SELECT id, slot, username, full_name, token_version FROM admins WHERE id = ?')
      .get(payload.sub) as AdminRecord | undefined;
    if (!admin || admin.token_version !== payload.tokenVersion) {
      res.status(401).json({ error: 'Session invalidated. Please sign in again.' });
      return;
    }
    req.authUser = {
      id: admin.id,
      role: 'admin',
      slot: admin.slot,
      username: admin.username,
      fullName: admin.full_name,
    };
    next();
    return;
  }

  const student = db
    .prepare(
      'SELECT id, student_code, full_name, class_id, is_active, token_version FROM students WHERE id = ?'
    )
    .get(payload.sub) as StudentRecord | undefined;

  if (!student || student.token_version !== payload.tokenVersion) {
    res.status(401).json({ error: 'Session invalidated. Please sign in again.' });
    return;
  }
  if (student.is_active !== 1) {
    res.status(403).json({
      error: `Your account is currently deactivated. Please contact Master ${ACADEMY_INFO.masterName} (${ACADEMY_INFO.contact}).`,
    });
    return;
  }

  req.authUser = {
    id: student.id,
    role: 'student',
    studentCode: student.student_code,
    fullName: student.full_name,
    classId: student.class_id,
  };
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}

function requireStudent(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.authUser || req.authUser.role !== 'student') {
      res.status(403).json({ error: 'Student account access required.' });
      return;
    }
    next();
  });
}

export function createApiRouter(): express.Router {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));

  // ---------------------------------------------------------------------------
  // Public academy metadata & first-run setup status
  // ---------------------------------------------------------------------------
  router.get('/public/academy-info', (_req, res) => {
    const classes = db
      .prepare('SELECT id, name, slug, days_json, start_time, end_time, updated_at FROM classes ORDER BY rowid ASC')
      .all() as unknown as ClassRecord[];

    res.json({
      ...ACADEMY_INFO,
      needsInitialSetup: getAdminCount() < 2,
      classes: classes.map(formatClassRow),
    });
  });

  // One-time atomic setup for the two administrator accounts when not configured via env
  router.post('/auth/setup-admins', async (req, res) => {
    try {
      if (getAdminCount() >= 2) {
        res.status(409).json({ error: 'Administrator accounts are already configured.' });
        return;
      }

      const body = req.body as {
        admin1?: { username?: unknown; fullName?: unknown; password?: unknown };
        admin2?: { username?: unknown; fullName?: unknown; password?: unknown };
      };

      const a1User = typeof body?.admin1?.username === 'string' ? body.admin1.username.trim().toLowerCase() : '';
      const a1Name = typeof body?.admin1?.fullName === 'string' ? body.admin1.fullName.trim() : '';
      const a1Pass = typeof body?.admin1?.password === 'string' ? body.admin1.password : '';

      const a2User = typeof body?.admin2?.username === 'string' ? body.admin2.username.trim().toLowerCase() : '';
      const a2Name = typeof body?.admin2?.fullName === 'string' ? body.admin2.fullName.trim() : '';
      const a2Pass = typeof body?.admin2?.password === 'string' ? body.admin2.password : '';

      const usernamePattern = /^[a-z0-9_.-]{3,32}$/;
      if (!usernamePattern.test(a1User) || !usernamePattern.test(a2User)) {
        res.status(400).json({
          error: 'Usernames must be 3–32 characters using letters, numbers, underscores, dots, or hyphens.',
        });
        return;
      }
      if (a1User === a2User) {
        res.status(400).json({ error: 'Administrator 1 and Administrator 2 must have different usernames.' });
        return;
      }
      if (!a1Name || a1Name.length > 80 || !a2Name || a2Name.length > 80) {
        res.status(400).json({ error: 'Both administrator full names are required (max 80 characters).' });
        return;
      }
      if (a1Pass.length < 8 || a2Pass.length < 8) {
        res.status(400).json({ error: 'Administrator passwords must be at least 8 characters long.' });
        return;
      }

      const hash1 = await hashPassword(a1Pass);
      const hash2 = await hashPassword(a2Pass);
      const now = new Date().toISOString();

      db.exec('BEGIN IMMEDIATE');
      try {
        if (getAdminCount() >= 2) {
          db.exec('ROLLBACK');
          res.status(409).json({ error: 'Administrator accounts are already configured.' });
          return;
        }
        db.prepare('DELETE FROM admins').run();
        const insertAdmin = db.prepare(
          `INSERT INTO admins (slot, username, full_name, password_hash, token_version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`
        );
        insertAdmin.run(1, a1User, a1Name, hash1, now, now);
        insertAdmin.run(2, a2User, a2Name, hash2, now, now);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      res.status(201).json({ message: 'Both administrator accounts created successfully.' });
    } catch {
      res.status(500).json({ error: 'Failed to initialize administrator accounts.' });
    }
  });

  // ---------------------------------------------------------------------------
  // Authentication endpoints
  // ---------------------------------------------------------------------------
  router.post('/auth/admin/login', async (req, res) => {
    const ip = getClientIp(req);
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const rateKey = `admin:${ip}:${username}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many failed login attempts. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }

    const admin = db
      .prepare('SELECT id, slot, username, full_name, password_hash, token_version FROM admins WHERE username = ?')
      .get(username) as AdminRecord | undefined;

    if (!admin || !(await verifyPassword(password, admin.password_hash))) {
      recordFailedLogin(rateKey);
      res.status(401).json({ error: 'Invalid administrator username or password.' });
      return;
    }

    clearLoginFailures(rateKey);
    const token = signToken({
      sub: admin.id,
      role: 'admin',
      tokenVersion: admin.token_version,
    });

    res.json({
      token,
      user: {
        id: admin.id,
        role: 'admin',
        slot: admin.slot,
        username: admin.username,
        fullName: admin.full_name,
      },
    });
  });

  router.post('/auth/student/login', async (req, res) => {
    const ip = getClientIp(req);
    const studentCode =
      typeof req.body?.studentCode === 'string' ? req.body.studentCode.trim().toUpperCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!studentCode || !password) {
      res.status(400).json({ error: 'Student ID and password are required.' });
      return;
    }

    const rateKey = `student:${ip}:${studentCode}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many failed login attempts. Please wait ${limit.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }

    const student = db
      .prepare(
        'SELECT id, student_code, full_name, class_id, is_active, password_hash, token_version FROM students WHERE student_code = ?'
      )
      .get(studentCode) as StudentRecord | undefined;

    if (!student || !(await verifyPassword(password, student.password_hash))) {
      recordFailedLogin(rateKey);
      res.status(401).json({ error: 'Invalid Student ID or password.' });
      return;
    }

    if (student.is_active !== 1) {
      res.status(403).json({
        error: `Your student account is deactivated. Please contact Master ${ACADEMY_INFO.masterName} (${ACADEMY_INFO.contact}).`,
      });
      return;
    }

    clearLoginFailures(rateKey);
    const token = signToken({
      sub: student.id,
      role: 'student',
      tokenVersion: student.token_version,
    });

    res.json({
      token,
      user: {
        id: student.id,
        role: 'student',
        studentCode: student.student_code,
        fullName: student.full_name,
        classId: student.class_id,
      },
    });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------------------------------------------------------------------
  // Admin account management
  // ---------------------------------------------------------------------------
  router.get('/admin/admins', requireAdmin, (_req, res) => {
    const rows = db
      .prepare('SELECT id, slot, username, full_name, updated_at FROM admins ORDER BY slot ASC')
      .all() as Array<{ id: number; slot: number; username: string; full_name: string; updated_at: string }>;

    res.json({
      admins: rows.map((r) => ({
        id: r.id,
        slot: r.slot,
        username: r.username,
        fullName: r.full_name,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/admin/change-password', requireAdmin, async (req: AuthedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'Current password is required and new password must be at least 8 characters.' });
      return;
    }

    const admin = db
      .prepare('SELECT id, password_hash, token_version FROM admins WHERE id = ?')
      .get(req.authUser!.id) as AdminRecord | undefined;

    if (!admin || !(await verifyPassword(currentPassword, admin.password_hash))) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = await hashPassword(newPassword);
    const nextVersion = admin.token_version + 1;
    const now = new Date().toISOString();

    db.prepare('UPDATE admins SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      nextVersion,
      now,
      admin.id
    );

    const newToken = signToken({
      sub: admin.id,
      role: 'admin',
      tokenVersion: nextVersion,
    });

    res.json({
      message: 'Password updated successfully.',
      token: newToken,
    });
  });

  // ---------------------------------------------------------------------------
  // Admin overview dashboard statistics
  // ---------------------------------------------------------------------------
  router.get('/admin/overview', requireAdmin, (req, res) => {
    const monthParam = typeof req.query.month === 'string' && isValidMonthString(req.query.month)
      ? req.query.month
      : getCurrentMonthString();
    const today = getTodayDateString();
    const monthLike = `${monthParam}-%`;

    const totals = db
      .prepare(
        `SELECT
           COUNT(*) AS total_students,
           SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_students,
           SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS inactive_students
         FROM students`
      )
      .get() as { total_students: number; active_students: number | null; inactive_students: number | null };

    const classes = db
      .prepare('SELECT id, name, slug, days_json, start_time, end_time, updated_at FROM classes ORDER BY rowid ASC')
      .all() as unknown as ClassRecord[];

    const classBreakdown = classes.map((cls) => {
      const counts = db
        .prepare(
          `SELECT
             COUNT(*) AS total,
             SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active
           FROM students WHERE class_id = ?`
        )
        .get(cls.id) as { total: number; active: number | null };

      const todayRows = db
        .prepare(
          `SELECT
             COUNT(*) AS marked,
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_count,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_count
           FROM attendance
           WHERE class_id = ? AND attendance_date = ?`
        )
        .get(cls.id, today) as { marked: number; present_count: number | null; absent_count: number | null };

      const monthSessionsRow = db
        .prepare(
          `SELECT COUNT(DISTINCT attendance_date) AS sessions_held
           FROM attendance
           WHERE class_id = ? AND attendance_date LIKE ?`
        )
        .get(cls.id, monthLike) as { sessions_held: number };

      const monthCounts = db
        .prepare(
          `SELECT
             COUNT(*) AS total_entries,
             SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present_count,
             SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent_count
           FROM attendance
           WHERE class_id = ? AND attendance_date LIKE ?`
        )
        .get(cls.id, monthLike) as {
        total_entries: number;
        present_count: number | null;
        absent_count: number | null;
      };

      const totalEntries = Number(monthCounts.total_entries || 0);
      const presentCount = Number(monthCounts.present_count || 0);
      const absentCount = Number(monthCounts.absent_count || 0);
      const monthlyPercentage =
        totalEntries > 0 ? Math.round((presentCount / totalEntries) * 1000) / 10 : 0;

      const todayMarked = Number(todayRows.marked || 0);
      const todayPresent = Number(todayRows.present_count || 0);
      const todayAbsent = Number(todayRows.absent_count || 0);

      return {
        ...formatClassRow(cls),
        totalStudents: Number(counts.total || 0),
        activeStudents: Number(counts.active || 0),
        today: {
          marked: todayMarked,
          present: todayPresent,
          absent: todayAbsent,
          percentage: todayMarked > 0 ? Math.round((todayPresent / todayMarked) * 1000) / 10 : 0,
        },
        monthly: {
          sessionsHeld: Number(monthSessionsRow.sessions_held || 0),
          totalEntries,
          present: presentCount,
          absent: absentCount,
          percentage: monthlyPercentage,
        },
      };
    });

    const todayAggregate = classBreakdown.reduce(
      (acc, c) => {
        acc.marked += c.today.marked;
        acc.present += c.today.present;
        acc.absent += c.today.absent;
        return acc;
      },
      { marked: 0, present: 0, absent: 0 }
    );

    const monthAggregate = classBreakdown.reduce(
      (acc, c) => {
        acc.sessionsHeld += c.monthly.sessionsHeld;
        acc.totalEntries += c.monthly.totalEntries;
        acc.present += c.monthly.present;
        acc.absent += c.monthly.absent;
        return acc;
      },
      { sessionsHeld: 0, totalEntries: 0, present: 0, absent: 0 }
    );

    res.json({
      month: monthParam,
      monthLabel: formatMonthLabel(monthParam),
      todayDate: today,
      students: {
        total: Number(totals.total_students || 0),
        active: Number(totals.active_students || 0),
        inactive: Number(totals.inactive_students || 0),
      },
      todaySummary: {
        ...todayAggregate,
        percentage:
          todayAggregate.marked > 0
            ? Math.round((todayAggregate.present / todayAggregate.marked) * 1000) / 10
            : 0,
      },
      monthlySummary: {
        ...monthAggregate,
        percentage:
          monthAggregate.totalEntries > 0
            ? Math.round((monthAggregate.present / monthAggregate.totalEntries) * 1000) / 10
            : 0,
      },
      classes: classBreakdown,
    });
  });

  // ---------------------------------------------------------------------------
  // Class schedules management
  // ---------------------------------------------------------------------------
  router.get('/admin/classes', requireAdmin, (_req, res) => {
    const rows = db
      .prepare('SELECT id, name, slug, days_json, start_time, end_time, updated_at FROM classes ORDER BY rowid ASC')
      .all() as unknown as ClassRecord[];
    res.json({ classes: rows.map(formatClassRow) });
  });

  router.put('/admin/classes/:id', requireAdmin, (req, res) => {
    const classId = req.params.id;
    const existing = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId) as { id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    const startTime = req.body?.startTime;
    const endTime = req.body?.endTime;
    if (!isValidTimeString(startTime) || !isValidTimeString(endTime)) {
      res.status(400).json({ error: 'Valid 24-hour start and end times (HH:MM) are required.' });
      return;
    }
    if (startTime >= endTime) {
      res.status(400).json({ error: 'End time must be later than start time.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE classes SET start_time = ?, end_time = ?, updated_at = ? WHERE id = ?').run(
      startTime,
      endTime,
      now,
      classId
    );

    const updated = db
      .prepare('SELECT id, name, slug, days_json, start_time, end_time, updated_at FROM classes WHERE id = ?')
      .get(classId) as unknown as ClassRecord;

    res.json({ classSchedule: formatClassRow(updated) });
  });

  // ---------------------------------------------------------------------------
  // Student management
  // ---------------------------------------------------------------------------
  router.get('/admin/students', requireAdmin, (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : 'all';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    if (search.length > 0) {
      whereClauses.push('(s.full_name LIKE ? OR s.student_code LIKE ? OR s.mobile LIKE ?)');
      const likeTerm = `%${search}%`;
      params.push(likeTerm, likeTerm, likeTerm);
    }
    if (classId !== 'all' && classId.length > 0) {
      whereClauses.push('s.class_id = ?');
      params.push(classId);
    }
    if (status === 'active') {
      whereClauses.push('s.is_active = 1');
    } else if (status === 'inactive') {
      whereClauses.push('s.is_active = 0');
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const currentMonth = getCurrentMonthString();

    const rows = db
      .prepare(
        `SELECT
           s.id, s.student_code, s.full_name, s.mobile, s.age, s.guardian_name,
           s.address, s.joined_date, s.class_id, s.is_active, s.created_at, s.updated_at,
           c.name AS class_name, c.start_time, c.end_time
         FROM students s
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY s.is_active DESC, s.id DESC`
      )
      .all(...params) as Array<{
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
      created_at: string;
      updated_at: string;
      class_name: string;
      start_time: string;
      end_time: string;
    }>;

    const students = rows.map((row) => {
      const monthStats = calculateStudentAttendanceStats(row.id, row.class_id, row.joined_date, currentMonth);
      const overallStats = calculateStudentAttendanceStats(row.id, row.class_id, row.joined_date);
      return {
        id: row.id,
        studentCode: row.student_code,
        fullName: row.full_name,
        mobile: row.mobile,
        age: row.age,
        guardianName: row.guardian_name,
        address: row.address,
        joinedDate: row.joined_date,
        classId: row.class_id,
        className: row.class_name,
        classTiming: `${row.start_time} - ${row.end_time}`,
        isActive: row.is_active === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        currentMonthPercentage: monthStats.percentage,
        overallPercentage: overallStats.percentage,
      };
    });

    res.json({ students });
  });

  router.post('/admin/students', requireAdmin, async (req, res) => {
    try {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const mobile = typeof req.body?.mobile === 'string' ? req.body.mobile.trim() : '';
      const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const guardianName =
        typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() || null : null;
      const address = typeof req.body?.address === 'string' ? req.body.address.trim() || null : null;
      const joinedDate =
        typeof req.body?.joinedDate === 'string' && req.body.joinedDate.trim()
          ? req.body.joinedDate.trim()
          : getTodayDateString();

      let age: number | null = null;
      if (req.body?.age !== undefined && req.body?.age !== null && req.body?.age !== '') {
        const parsedAge = Number(req.body.age);
        if (!Number.isInteger(parsedAge) || parsedAge < 3 || parsedAge > 99) {
          res.status(400).json({ error: 'Age must be a whole number between 3 and 99.' });
          return;
        }
        age = parsedAge;
      }

      if (!fullName || fullName.length > 100) {
        res.status(400).json({ error: 'Student full name is required (max 100 characters).' });
        return;
      }
      if (!/^[0-9+\-\s]{7,18}$/.test(mobile)) {
        res.status(400).json({ error: 'Please enter a valid mobile number (7–18 digits).' });
        return;
      }
      if (!isValidDateString(joinedDate)) {
        res.status(400).json({ error: 'Joined date must be in YYYY-MM-DD format.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Initial student password must be at least 6 characters.' });
        return;
      }

      const cls = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId) as { id: string } | undefined;
      if (!cls) {
        res.status(400).json({ error: 'Please select a valid class timing.' });
        return;
      }

      const studentCode = generateNextStudentCode(joinedDate);
      const passwordHash = await hashPassword(password);
      const now = new Date().toISOString();

      const result = db
        .prepare(
          `INSERT INTO students (
             student_code, full_name, mobile, age, guardian_name, address,
             joined_date, class_id, is_active, password_hash, token_version, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`
        )
        .run(
          studentCode,
          fullName,
          mobile,
          age,
          guardianName,
          address,
          joinedDate,
          classId,
          passwordHash,
          now,
          now
        );

      res.status(201).json({
        student: {
          id: Number(result.lastInsertRowid),
          studentCode,
          fullName,
          mobile,
          age,
          guardianName,
          address,
          joinedDate,
          classId,
          isActive: true,
        },
      });
    } catch {
      res.status(500).json({ error: 'Failed to create student account.' });
    }
  });

  router.put('/admin/students/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student record ID.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM students WHERE id = ?').get(id) as { id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const mobile = typeof req.body?.mobile === 'string' ? req.body.mobile.trim() : '';
    const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
    const guardianName =
      typeof req.body?.guardianName === 'string' ? req.body.guardianName.trim() || null : null;
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() || null : null;
    const joinedDate = typeof req.body?.joinedDate === 'string' ? req.body.joinedDate.trim() : '';

    let age: number | null = null;
    if (req.body?.age !== undefined && req.body?.age !== null && req.body?.age !== '') {
      const parsedAge = Number(req.body.age);
      if (!Number.isInteger(parsedAge) || parsedAge < 3 || parsedAge > 99) {
        res.status(400).json({ error: 'Age must be a whole number between 3 and 99.' });
        return;
      }
      age = parsedAge;
    }

    if (!fullName || fullName.length > 100) {
      res.status(400).json({ error: 'Student full name is required (max 100 characters).' });
      return;
    }
    if (!/^[0-9+\-\s]{7,18}$/.test(mobile)) {
      res.status(400).json({ error: 'Please enter a valid mobile number (7–18 digits).' });
      return;
    }
    if (!isValidDateString(joinedDate)) {
      res.status(400).json({ error: 'Joined date must be in YYYY-MM-DD format.' });
      return;
    }

    const cls = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId) as { id: string } | undefined;
    if (!cls) {
      res.status(400).json({ error: 'Please select a valid class timing.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE students
       SET full_name = ?, mobile = ?, age = ?, guardian_name = ?, address = ?, joined_date = ?, class_id = ?, updated_at = ?
       WHERE id = ?`
    ).run(fullName, mobile, age, guardianName, address, joinedDate, classId, now, id);

    res.json({ message: 'Student details updated successfully.' });
  });

  router.patch('/admin/students/:id/status', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student record ID.' });
      return;
    }

    const isActive = req.body?.isActive;
    if (typeof isActive !== 'boolean') {
      res.status(400).json({ error: 'isActive boolean value is required.' });
      return;
    }

    const existing = db.prepare('SELECT id, token_version FROM students WHERE id = ?').get(id) as
      | { id: number; token_version: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const now = new Date().toISOString();
    const nextTokenVersion = isActive ? existing.token_version : existing.token_version + 1;

    db.prepare('UPDATE students SET is_active = ?, token_version = ?, updated_at = ? WHERE id = ?').run(
      isActive ? 1 : 0,
      nextTokenVersion,
      now,
      id
    );

    res.json({
      message: isActive ? 'Student account activated.' : 'Student account deactivated.',
      isActive,
    });
  });

  router.post('/admin/students/:id/reset-password', requireAdmin, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student record ID.' });
      return;
    }

    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const existing = db.prepare('SELECT id, token_version FROM students WHERE id = ?').get(id) as
      | { id: number; token_version: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const hash = await hashPassword(newPassword);
    const now = new Date().toISOString();
    db.prepare('UPDATE students SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?').run(
      hash,
      existing.token_version + 1,
      now,
      id
    );

    res.json({ message: 'Student password reset successfully.' });
  });

  // ---------------------------------------------------------------------------
  // Attendance management (class-isolated)
  // ---------------------------------------------------------------------------
  router.get('/admin/attendance', requireAdmin, (req, res) => {
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : getTodayDateString();

    if (!isValidDateString(date)) {
      res.status(400).json({ error: 'Date must be in YYYY-MM-DD format.' });
      return;
    }

    const cls = db
      .prepare('SELECT id, name, slug, days_json, start_time, end_time, updated_at FROM classes WHERE id = ?')
      .get(classId) as ClassRecord | undefined;

    if (!cls) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    const formattedClass = formatClassRow(cls);
    const [y, m, d] = date.split('-').map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const isScheduledWeekday = formattedClass.days.includes(dayOfWeek);

    const rows = db
      .prepare(
        `SELECT
           s.id AS student_id,
           s.student_code,
           s.full_name,
           s.mobile,
           s.joined_date,
           a.id AS attendance_id,
           a.status,
           a.notes,
           a.updated_at AS marked_at
         FROM students s
         LEFT JOIN attendance a
           ON a.student_id = s.id AND a.class_id = ? AND a.attendance_date = ?
         WHERE s.class_id = ? AND s.is_active = 1
         ORDER BY s.full_name ASC, s.student_code ASC`
      )
      .all(classId, date, classId) as Array<{
      student_id: number;
      student_code: string;
      full_name: string;
      mobile: string;
      joined_date: string;
      attendance_id: number | null;
      status: 'present' | 'absent' | null;
      notes: string | null;
      marked_at: string | null;
    }>;

    let presentCount = 0;
    let absentCount = 0;
    let markedCount = 0;
    for (const r of rows) {
      if (r.status === 'present') {
        presentCount += 1;
        markedCount += 1;
      } else if (r.status === 'absent') {
        absentCount += 1;
        markedCount += 1;
      }
    }

    res.json({
      classSchedule: formattedClass,
      date,
      isScheduledWeekday,
      summary: {
        totalActiveStudents: rows.length,
        markedCount,
        presentCount,
        absentCount,
      },
      roster: rows.map((r) => ({
        studentId: r.student_id,
        studentCode: r.student_code,
        fullName: r.full_name,
        mobile: r.mobile,
        joinedDate: r.joined_date,
        attendanceId: r.attendance_id,
        status: r.status,
        notes: r.notes,
        markedAt: r.marked_at,
      })),
    });
  });

  router.post('/admin/attendance/session', requireAdmin, (req: AuthedRequest, res) => {
    const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const records = Array.isArray(req.body?.records) ? req.body.records : null;

    if (!classId || !isValidDateString(date) || !records || records.length === 0) {
      res.status(400).json({ error: 'Valid classId, date (YYYY-MM-DD), and attendance records are required.' });
      return;
    }

    const cls = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId) as { id: string } | undefined;
    if (!cls) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    const seenStudentIds = new Set<number>();
    const validatedEntries: Array<{ studentId: number; status: 'present' | 'absent'; notes: string | null }> = [];

    for (const entry of records) {
      const studentId = Number(entry?.studentId);
      const status = entry?.status;
      const notes = typeof entry?.notes === 'string' ? entry.notes.trim().slice(0, 200) || null : null;

      if (!Number.isInteger(studentId) || studentId <= 0 || (status !== 'present' && status !== 'absent')) {
        res.status(400).json({ error: 'Each attendance entry must include a valid studentId and status (present or absent).' });
        return;
      }
      if (seenStudentIds.has(studentId)) {
        res.status(400).json({ error: 'Duplicate student attendance entry detected in submission.' });
        return;
      }
      seenStudentIds.add(studentId);

      // Verify student belongs strictly to this class and is active
      const student = db
        .prepare('SELECT id, class_id, is_active, full_name FROM students WHERE id = ?')
        .get(studentId) as { id: number; class_id: string; is_active: number; full_name: string } | undefined;

      if (!student) {
        res.status(404).json({ error: `Student ID #${studentId} was not found.` });
        return;
      }
      if (student.class_id !== classId) {
        res.status(400).json({
          error: `${student.full_name} is not assigned to this class schedule and cannot be marked in this session.`,
        });
        return;
      }
      if (student.is_active !== 1) {
        res.status(400).json({
          error: `${student.full_name} is deactivated and cannot be marked.`,
        });
        return;
      }

      validatedEntries.push({ studentId, status, notes });
    }

    const now = new Date().toISOString();
    const adminId = req.authUser!.id;

    const upsertStmt = db.prepare(
      `INSERT INTO attendance (
         student_id, class_id, attendance_date, status, marked_by_admin_id, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, class_id, attendance_date)
       DO UPDATE SET
         status = excluded.status,
         marked_by_admin_id = excluded.marked_by_admin_id,
         notes = excluded.notes,
         updated_at = excluded.updated_at`
    );

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const item of validatedEntries) {
        upsertStmt.run(
          item.studentId,
          classId,
          date,
          item.status,
          adminId,
          item.notes,
          now,
          now
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({
      message: `Saved attendance for ${validatedEntries.length} student(s) on ${date}.`,
      savedCount: validatedEntries.length,
    });
  });

  router.patch('/admin/attendance/record', requireAdmin, (req: AuthedRequest, res) => {
    const studentId = Number(req.body?.studentId);
    const classId = typeof req.body?.classId === 'string' ? req.body.classId.trim() : '';
    const date = typeof req.body?.date === 'string' ? req.body.date.trim() : '';
    const status = req.body?.status;

    if (
      !Number.isInteger(studentId) ||
      studentId <= 0 ||
      !classId ||
      !isValidDateString(date) ||
      (status !== 'present' && status !== 'absent')
    ) {
      res.status(400).json({ error: 'Valid studentId, classId, date, and status are required.' });
      return;
    }

    const student = db
      .prepare('SELECT id, class_id, is_active, full_name FROM students WHERE id = ?')
      .get(studentId) as { id: number; class_id: string; is_active: number; full_name: string } | undefined;

    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (student.class_id !== classId) {
      res.status(400).json({
        error: `${student.full_name} is assigned to a different class schedule.`,
      });
      return;
    }
    if (student.is_active !== 1) {
      res.status(400).json({ error: 'Cannot mark attendance for a deactivated student.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO attendance (
         student_id, class_id, attendance_date, status, marked_by_admin_id, notes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(student_id, class_id, attendance_date)
       DO UPDATE SET
         status = excluded.status,
         marked_by_admin_id = excluded.marked_by_admin_id,
         updated_at = excluded.updated_at`
    ).run(studentId, classId, date, status, req.authUser!.id, now, now);

    res.json({ message: 'Attendance record updated.' });
  });

  // ---------------------------------------------------------------------------
  // Monthly reports
  // ---------------------------------------------------------------------------
  router.get('/admin/reports/monthly', requireAdmin, (req, res) => {
    const month =
      typeof req.query.month === 'string' && isValidMonthString(req.query.month)
        ? req.query.month
        : getCurrentMonthString();
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : 'all';

    const whereSql = classId !== 'all' && classId.length > 0 ? 'WHERE s.class_id = ?' : '';
    const params = classId !== 'all' && classId.length > 0 ? [classId] : [];

    const students = db
      .prepare(
        `SELECT
           s.id, s.student_code, s.full_name, s.mobile, s.joined_date, s.class_id, s.is_active,
           c.name AS class_name, c.start_time, c.end_time
         FROM students s
         JOIN classes c ON c.id = s.class_id
         ${whereSql}
         ORDER BY c.rowid ASC, s.full_name ASC`
      )
      .all(...params) as Array<{
      id: number;
      student_code: string;
      full_name: string;
      mobile: string;
      joined_date: string;
      class_id: string;
      is_active: number;
      class_name: string;
      start_time: string;
      end_time: string;
    }>;

    const reportRows = students.map((s) => {
      const monthStats = calculateStudentAttendanceStats(s.id, s.class_id, s.joined_date, month);
      const overallStats = calculateStudentAttendanceStats(s.id, s.class_id, s.joined_date);
      return {
        studentId: s.id,
        studentCode: s.student_code,
        fullName: s.full_name,
        mobile: s.mobile,
        classId: s.class_id,
        className: s.class_name,
        classTiming: `${s.start_time} - ${s.end_time}`,
        isActive: s.is_active === 1,
        monthly: monthStats,
        overall: overallStats,
      };
    });

    res.json({
      month,
      monthLabel: formatMonthLabel(month),
      rows: reportRows,
    });
  });

  // ---------------------------------------------------------------------------
  // Student dashboard (strictly read-only, own percentages only, no register)
  // ---------------------------------------------------------------------------
  router.get('/student/dashboard', requireStudent, (req: AuthedRequest, res) => {
    const student = db
      .prepare(
        `SELECT
           s.id, s.student_code, s.full_name, s.joined_date, s.class_id, s.is_active,
           c.name AS class_name, c.slug AS class_slug, c.days_json, c.start_time, c.end_time
         FROM students s
         JOIN classes c ON c.id = s.class_id
         WHERE s.id = ?`
      )
      .get(req.authUser!.id) as
      | {
          id: number;
          student_code: string;
          full_name: string;
          joined_date: string;
          class_id: string;
          is_active: number;
          class_name: string;
          class_slug: string;
          days_json: string;
          start_time: string;
          end_time: string;
        }
      | undefined;

    if (!student || student.is_active !== 1) {
      res.status(403).json({
        error: `Your student account is unavailable. Please contact Master ${ACADEMY_INFO.masterName} (${ACADEMY_INFO.contact}).`,
      });
      return;
    }

    const currentMonth = getCurrentMonthString();
    const monthly = calculateStudentAttendanceStats(
      student.id,
      student.class_id,
      student.joined_date,
      currentMonth
    );
    const overall = calculateStudentAttendanceStats(
      student.id,
      student.class_id,
      student.joined_date
    );

    res.json({
      student: {
        studentCode: student.student_code,
        fullName: student.full_name,
        classSchedule: {
          name: student.class_name,
          days: JSON.parse(student.days_json) as number[],
          startTime: student.start_time,
          endTime: student.end_time,
        },
        currentMonth: {
          month: currentMonth,
          label: formatMonthLabel(currentMonth),
          percentage: monthly.percentage,
          presentDays: monthly.presentDays,
          scheduledDays: monthly.scheduledDays,
        },
        overall: {
          percentage: overall.percentage,
          presentDays: overall.presentDays,
          scheduledDays: overall.scheduledDays,
        },
      },
      academy: ACADEMY_INFO,
    });
  });

  return router;
}
