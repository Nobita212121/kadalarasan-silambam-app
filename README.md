# Kadalarasan Silambam Sports & Martial Arts Academy — Attendance Management System

**Chief Master:** Moorthi  
**Contact:** 9840161381  

## Features Implemented

- **Role-Based Portals**:
  - **Two Authorized Administrators**: Supports strictly 2 admin accounts (`slot IN (1, 2)` enforced at the database level) sharing the full management dashboard.
  - **Unlimited Student Accounts**: Each student logs in with their auto-generated unique Student ID (`KSA-YYYY-NNN`) and password to view only their own name, Student ID, assigned class timing, current month attendance percentage, and overall attendance percentage.
- **Three Class Schedules**:
  - `Saturday - Sunday`
  - `Wednesday - Friday`
  - `Thursday - Sunday`
  - Administrators can configure exact start and end times for all three schedules. Attendance rosters are isolated per class schedule.
- **Attendance Tracking & Formula**:
  - Attendance Percentage = `(Total Present Days / Total Scheduled Class Days) × 100`
  - Database `UNIQUE(student_id, class_id, attendance_date)` constraint prevents duplicate entries while allowing administrators to correct saved records.
- **Security**:
  - Passwords hashed server-side using `crypto.scrypt` with random 16-byte per-user salts and `timingSafeEqual` verification.
  - HMAC-SHA256 signed session tokens held in React memory and verified on every protected API call.
  - Parameterized SQLite queries (`node:sqlite`), login rate limiting, and server-side RBAC enforcement.

---

## Initial Administrator Credentials & Setup

You can initialize the two authorized administrator accounts in either of two ways:

1. **First-Run Setup Screen (Default on fresh launch)**:
   - Open the portal for the first time.
   - Enter usernames, display names, and strong passwords (minimum 8 characters) for **Administrator 1 (Master Moorthi)** and **Administrator 2 (Co-Admin)**.
   - Once submitted, the setup form locks permanently so no additional admin accounts can ever be created.
2. **Environment Variables (Recommended for production deployment)**:
   - Set `ADMIN1_USERNAME`, `ADMIN1_PASSWORD`, `ADMIN1_FULLNAME`, `ADMIN2_USERNAME`, `ADMIN2_PASSWORD`, `ADMIN2_FULLNAME`, and `SESSION_SECRET` in your hosting environment secrets (see `.env.example`).

---

## Creating Student Accounts

1. Sign in to the **Administrator Login** portal.
2. Open **Students** in the sidebar and click **Add Student**.
3. Enter the student's Full Name, Mobile Number, optional Age/Guardian/Address, Joined Date, Assigned Class Schedule, and an initial password (minimum 6 characters).
4. Submit the form—the system automatically generates a unique Student ID (e.g., `KSA-2026-001`). Share the Student ID and initial password with the student.
5. Administrators can reset student passwords or activate/deactivate student accounts anytime from the **Students** directory.

---

## Deployment Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Set `SESSION_SECRET` (at least 16 random characters) and optional `ADMIN1_*` / `ADMIN2_*` secrets in your server environment.
3. **Build the frontend bundle**:
   ```bash
   npm run build
   ```
4. **Start the production server** (serves both `/api/*` and the built `dist/` frontend on port `3000`):
   ```bash
   NODE_ENV=production npm start
   ```
5. **Development server**:
   ```bash
   npm run dev
   ```
