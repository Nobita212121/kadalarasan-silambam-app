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
  role: 'admin';
  slot: 1 | 2;
  username: string;
  fullName: string;
  workspaceKey: string;
  vaultKey: string;
}

export interface AdminSlotInfo {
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
  studentCode: string;
  fullName: string;
  mobile: string;
  joinedDate: string;
  isMarked: boolean;
  status: 'present' | 'absent' | null;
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
