# FEAT-01: Authentication, First-Login Reset & Session Management

## Feature Information
- **Feature Name:** Authentication, First-Login Password Reset & Session Management
- **Feature ID:** `FEAT-01`
- **Description:** Client-side credential verification against `db.users`, forced password rotation on flagged accounts (`must_change`), demo sign-ins per department (demo build only), and in-memory session lifecycle (`currentUser` + Sign Out).
- **Business Purpose:** Restrict workstation access to active staff accounts and enforce password updates after admin provisioning or password resets.
- **Target User / Actor:** All ShipERP users (`admin`, `ops`, `finance`, `hr`, `viewer`).
- **Implementation Status:** Implemented (client-side only; no server token or persistent session across page reloads).

## User Experience
- **Accessibility:** Rendered automatically by `src/App.tsx` whenever `currentUser === null`. Sign out is accessible from `Header.tsx` (`Sign out` button).
- **Step-by-Step User Journey:**
  1. Unauthenticated user sees the branded `LoginScreen` card. In a demo build (`VITE_DEMO=true`) it is pre-filled with `admin@shiperp.local` / `Admin@123` and lists the demo sign-ins; in a normal build the form is empty.
  3. User clicks **Sign In to Workstation**.
  4. If `user.must_change` is `true`, the form transitions to a password-reset screen requiring a new password (`>= 8` characters).
  5. On success, `App` sets `currentUser`, displays the main workspace, and shows toast `"Welcome back, {user.name}!"`.
  6. Clicking **Sign out** in `Header` clears `currentUser` and returns to `LoginScreen`.
- **Inputs & Validation Rules:**
  - `email`: HTML `type="email"`, `required`, trimmed and lowercased before lookup.
  - `password`: HTML `type="password"`, `required`, hashed before comparison.
  - `newPassword` (forced reset): `minLength={8}`, `required`, checked in JS (`newPassword.length < 8`).
- **States:**
  - *Loading:* While `db === null`, `App.tsx` renders `"LOADING SHIPERP SUITE..."` spinner.
  - *Error:* `"Invalid email or inactive user account."` or `"Email or password is incorrect."` or `"Password must be at least 8 characters long."`.

## Technical Implementation
- **Source Files:** `src/components/LoginScreen.tsx`, `src/App.tsx`, `src/components/Header.tsx`, `src/services/db.ts`.
- **Key Functions:**
  - `hashPassword(p)` (`src/services/db.ts:81`): Computes `SHA-256` hex digest of `'shiperp:' + p` via `crypto.subtle.digest`, with a deterministic integer hash fallback (`'fallback_' + Math.abs(hash)`) if `crypto.subtle` is absent.
  - `handleLogin` (`LoginScreen.tsx:30`): Matches `users` by email, checks `user.active`, hashes password, checks `user.must_change`.
  - `handleSaveNewPassword` (`LoginScreen.tsx:56`): Hashes new password, invokes `onUpdateUserPassword(userId, newHash)` which sets `must_change: false` and calls `handleSaveDb`.
  - `handleSignOut` (`App.tsx:93`): Sets `currentUser(null)` and calls `notify('Signed out successfully.')`.
- **Data Model:** `User` (`src/types/erp.ts:10`) — `id`, `name`, `email`, `pass`, `role`, `branches`, `active`, `must_change`, `prefs`.
- **Database Operations:** Reads `db.users`; updates `db.users[i].pass` and `db.users[i].must_change` on password rotation. Note: `handleSaveNewPassword` does **not** call `logAudit`.

## Feature Dependencies
- Depends on `db.ts` (`loadDatabase`, `saveDatabase`, `hashPassword`, `seedDemoUsers`).
- Feeds `currentUser` into `Sidebar`, `Header`, and every view.

## Developer Notes
- **Session Persistence:** `currentUser` is stored only in React state (`useState<User | null>(null)` in `App.tsx:39`). Page refresh logs the user out.
- **Security Consideration:** Because `db.users` (including password hashes) resides in `localStorage['shiperp.v1']`, this mechanism is suitable only for local/demo workstations unless backed by server-side authentication.
- **Modifying:** To add real auth, replace `LoginScreen` verification with a `POST /api/auth/login` call and store an `HttpOnly` session cookie or bearer token.

## Updates (December 2026)
- **Demo build only** (`VITE_DEMO=true`, `src/utils/demo.ts` `DEMO_MODE`): the login screen lists demo sign-ins per department (click to fill): Admin `admin@shiperp.local` / `Admin@123`, Operations `ops@shiperp.local` / `Ops@123`, Accounting & finance `finance@shiperp.local` / `Finance@123`, HR `hr@shiperp.local` / `Hr@123`, and the department users are added once (`seedDemoUsers`, flag `db.demo_users_seeded`).
- **Normal build:** no demo users are added to new or existing databases, the login form is empty, and the first admin `admin@shiperp.local` / `Admin@123` is created with `must_change: true`, so the password must be changed at the first sign-in.
- After sign-in each role lands on its own department dashboard (FEAT-02) and sees only its department's menus (FEAT-23).
- Sign out no longer shows a toast and returns to the dashboard view for the next user.
- The theme selectors were removed from the header and the login card; the theme is chosen in Admin › Appearance and remembered in `localStorage['shiperp.theme']`.
