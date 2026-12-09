export interface ClassSchedule {
  id: string;
  name: string;
  slug: string;
  days: number[];
  startTime: string;
  endTime: string;
  updatedAt: string;
}

export interface AcademyInfo {
  academyName: string;
  masterName: string;
  contact: string;
  needsInitialSetup: boolean;
  classes: ClassSchedule[];
}

export interface AuthAdminUser {
  id: number;
  role: 'admin';
  slot: 1 | 2;
  username: string;
  fullName: string;
}

export interface AuthStudentUser {
  id: number;
  role: 'student';
  studentCode: string;
  fullName: string;
  classId: string;
}

export type AuthUser = AuthAdminUser | AuthStudentUser;

export interface AdminSlotInfo {
  id: number;
  slot: 1 | 2;
  username: string;
  fullName: string;
  updatedAt: string;
}

export interface AdminOverviewData {
  month: string;
  monthLabel: string;
  todayDate: string;
  students: {
    total: number;
    active: number;
    inactive: number;
  };
  todaySummary: {
    marked: number;
    present: number;
    absent: number;
    percentage: number;
  };
  monthlySummary: {
    sessionsHeld: number;
    totalEntries: number;
    present: number;
    absent: number;
    percentage: number;
  };
  classes: Array<
    ClassSchedule & {
      totalStudents: number;
      activeStudents: number;
      today: {
        marked: number;
        present: number;
        absent: number;
        percentage: number;
      };
      monthly: {
        sessionsHeld: number;
        totalEntries: number;
        present: number;
        absent: number;
        percentage: number;
      };
    }
  >;
}

export interface StudentRecordItem {
  id: number;
  studentCode: string;
  fullName: string;
  mobile: string;
  age: number | null;
  guardianName: string | null;
  address: string | null;
  joinedDate: string;
  classId: string;
  className: string;
  classTiming: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  currentMonthPercentage: number;
  overallPercentage: number;
}

export interface AttendanceRosterItem {
  studentId: number;
  studentCode: string;
  fullName: string;
  mobile: string;
  joinedDate: string;
  attendanceId: number | null;
  status: 'present' | 'absent' | null;
  notes: string | null;
  markedAt: string | null;
}

export interface AttendanceSessionResponse {
  classSchedule: ClassSchedule;
  date: string;
  isScheduledWeekday: boolean;
  summary: {
    totalActiveStudents: number;
    markedCount: number;
    presentCount: number;
    absentCount: number;
  };
  roster: AttendanceRosterItem[];
}

export interface MonthlyReportRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  mobile: string;
  classId: string;
  className: string;
  classTiming: string;
  isActive: boolean;
  monthly: {
    presentDays: number;
    absentDays: number;
    scheduledDays: number;
    percentage: number;
  };
  overall: {
    presentDays: number;
    absentDays: number;
    scheduledDays: number;
    percentage: number;
  };
}

export interface StudentDashboardData {
  student: {
    studentCode: string;
    fullName: string;
    classSchedule: {
      name: string;
      days: number[];
      startTime: string;
      endTime: string;
    };
    currentMonth: {
      month: string;
      label: string;
      percentage: number;
      presentDays: number;
      scheduledDays: number;
    };
    overall: {
      percentage: number;
      presentDays: number;
      scheduledDays: number;
    };
  };
  academy: {
    academyName: string;
    masterName: string;
    contact: string;
  };
}
