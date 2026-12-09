# Kadalarasan Silambam Sports & Martial Arts Academy — Attendance Management System

**Chief Master:** Moorthi  
**Contact:** 9840161381  

## Features Implemented

- **Password-Only Authentication (No Gmail Required)**:
  - **Two Authorized Administrators**: Strictly 2 admin slots (`slot_1` and `slot_2`) authenticated via Username + Password (PBKDF2-SHA256 derived keys stored in Cloud Firestore).
  - **Unlimited Student Accounts**: Each student logs in with only their auto-generated unique Student ID (`KSA-YYYY-NNN`) and Password to view **only** their own Name, Student ID, Assigned Class Timing, Current Month Attendance %, and Overall Attendance %.
- **Permanent Cloud Firestore Persistence**:
  - All administrator credentials, student records, class timings, and attendance entries are saved permanently in Cloud Firestore (`firestore.rules` validated & deployed).
- **Three Class Schedules**:
  - `Saturday - Sunday`
  - `Wednesday - Friday`
  - `Thursday - Sunday`
  - Administrators can configure exact start and end times for all three schedules. Attendance rosters are isolated per class schedule.
- **Attendance Tracking & Formula**:
  - `Attendance Percentage = (Total Present Days / Total Scheduled Class Days) × 100`
  - Deterministic record keys prevent duplicate attendance entries while allowing administrators to correct saved records.

---

## Initial Administrator Setup

1. Open the portal for the first time — the **Initial Administrator Setup** screen appears automatically.
2. Enter usernames, full names, and passwords (minimum 8 characters) for **Administrator 1 (Primary)** and **Administrator 2 (Co-Admin)**.
3. Once saved, setup locks permanently and both administrators can sign in via the **Admin Login** tab using their username and password.

---

## Creating Student Accounts

1. Sign in as an Administrator, open **Students**, and click **Add Student**.
2. Enter the student's Full Name, Mobile Number, optional Age/Guardian/Address, Joined Date, Assigned Class Schedule, and an initial password (minimum 6 characters).
3. Submit the form — a unique Student ID (`KSA-YYYY-NNN`) is generated automatically. Share the Student ID and password with the student.
4. Students sign in on the **Student Login** tab using only their Student ID and password (Student ID is remembered on their device).
5. Administrators can reset student passwords or activate/deactivate student accounts anytime from the **Students** directory.

---

## Deployment Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Build the frontend bundle**:
   ```bash
   npm run build
   ```
3. **Start the production server** (serves `dist/` on port `3000`):
   ```bash
   NODE_ENV=production npm start
   ```
4. **Development server**:
   ```bash
   npm run dev
   ```
