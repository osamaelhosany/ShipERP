# FEAT-23: Users, RBAC & Immutable Audit Trail

## Feature Information
- **Feature Name:** Users, RBAC & Immutable Audit Trail
- **Feature ID:** `FEAT-23`
- **Description:** Admin user provisioning across 5 RBAC roles (`admin`, `ops`, `finance`, `hr`, `viewer`), forced-rotation password resets, and chronological system audit trail viewer (`AuditView`).
- **Business Purpose:** Manage staff workstation credentials/roles and provide operational traceability for document generation, cargo releases, and financial events.
- **Target User / Actor:** System Admin (`admin`) only (`adminOnly: true` in `Sidebar.tsx`).
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Sidebar -> **Admin** -> **Users** (`currentView === 'users'`).
  - Sidebar -> **Admin** -> **Audit log** (`currentView === 'audit'`).
- **Users Actions:**
  - Create User (`Full Name *`, `Email Address *`, `Security Role`, `Initial Password *` pre-filled with a random one-time password from `tempPassword()`, refreshed after each new user). New users are granted access to all `db.branches` and flagged `must_change: true`.
  - **Reset Pass** -> generates a random 12-character one-time password (`tempPassword()` in `utils/demo.ts`: upper, lower, digit and symbol, from `crypto.getRandomValues`), sets `must_change: true`, logs `users.pass_reset`, and shows the password once in a banner on the Users screen for the admin to pass on privately.
- **Audit Trail:** Displays timestamp, operator email, action tag, and detail string for up to 200 most recent events (read-only).

## Technical Implementation
- **Source Files:** `src/views/AdminViews.tsx` (`UsersView` lines 273–426, `AuditView` lines 431–475), `src/services/db.ts` (`hashPassword`, `logAudit`).
- **Key Functions:**
  - `handleAddUser` (`AdminViews.tsx:286`): Async SHA-256 hashes initial password, appends `User`, logs `users.created`.
  - `handleResetPass`: hashes a new `tempPassword()`, sets `must_change: true`, logs `users.pass_reset`, shows the password once.
  - `logAudit(db, action, detail, email)` (`db.ts:127`): Prepends `{ at, user, action, detail }` to `db.audit` and caps array length at `200` (`slice(0, 200)`).

## Feature Dependencies
- `db.users` consumed by `LoginScreen.tsx`.
- `db.audit` populated by nearly all views and previewed (latest 8, plus most active users) on the dashboard's Admin tab.

## Developer Notes
- **Audit Retention Limit:** `logAudit` truncates `db.audit` at 200 entries (`db.ts:140-142`) to prevent `localStorage` quota exhaustion.
- **Still missing:** restricting `user.branches` to a subset of branches (new users get every branch).

## Department access (December 2026)
- **Role editing:** the role can be changed inline in the users table. The last active system admin cannot be demoted or disabled; you cannot disable your own account. Audit action `users.updated`.
- **Enable / disable:** a disabled user cannot sign in.
- **Role labels** (`ROLE_OPTIONS` in `src/utils/roles.ts`): System admin (all departments), Operations, Accounting & finance, HR & personnel, Viewer (read-only).
- **Screen access** (`canSeeView`): `admin` sees everything; `ops` sees Operations and Import screens plus All categories, and gets the Export and Import dashboard tabs (so does `viewer`); `finance` sees Accounting screens (including **Employee commissions**) plus All categories and **Amend & cancel fees** (to approve and invoice fees); `hr` sees HR only; `viewer` sees every working screen except HR, Employee commissions and the admin screens. Dashboard and Appearance are open to all. Company profile, Branches, Users and Audit log are admin only.
- `App.tsx` sends a user who lands on a screen outside their department back to the dashboard, so access is enforced on routing as well as in the sidebar (the earlier “direct URL access” gap is closed).
- **Demo sign-ins exist only in a demo build** (`VITE_DEMO=true`, see the configuration guide): `ops@shiperp.local` / `Ops@123`, `finance@shiperp.local` / `Finance@123`, `hr@shiperp.local` / `Hr@123` are then seeded once (`DEMO_USERS`, `seedDemoUsers`) and listed on the login screen. A normal build never adds them, to new or existing databases, and the login form is empty.
- In a normal build the first admin (`admin@shiperp.local` / `Admin@123`) must change the password at the first sign-in.

## Roles & permissions, problem reports and audit labels (December 2026, PRs 44–45)

- **Roles as data:** Admin › **Roles & permissions** (`roles`, admin only) lists the built-in roles (admin is the locked system role) and custom roles. Each role holds keys `<screen>.<view|create|edit|delete>` for every screen in `PERMISSION_MODULES` (grouped Operations, Import, Accounting, Admin); report-like screens (`VIEW_ONLY_MODULES`) only have View. A **Special actions** column grants dedicated operations, today `acid.issue_do` (Issue D/O, default for ops).
- Roles are saved in `db.roles` (`RoleDef`); `setRoleRegistry` feeds them to `canSeeView` / `hasPermission`. Edited built-ins and custom roles drive screen access; a custom role gets each department dashboard it has a screen in. Older databases without `roles` fall back to the built-in defaults (`builtinPermissions`).
- **Report a problem** (`problems`, open to everyone, `ProblemReportsView.tsx`): page, action, type, severity, description and up to a few images (2 MB each); the user gets a ticket number and sees **My reports**. The system admin sees every report and sets its status (New, In progress, Fixed, Closed), audited as `problems.status`.
- **Audit log** shows each action as words (`auditActionLabel`: `booking.cancelled` → *Booking cancelled*); the raw key is on hover.
