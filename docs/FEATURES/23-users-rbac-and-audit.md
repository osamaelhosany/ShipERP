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
  - Create User (`Full Name *`, `Email Address *`, `Security Role`, `Initial Password *` defaulting to `'User@123'`). New users are granted access to all `db.branches` and flagged `must_change: true`.
  - **Reset Pass** -> resets password hash to `'Admin@123'` (`must_change: true`) and logs `users.pass_reset`.
- **Audit Trail:** Displays timestamp, operator email, action tag, and detail string for up to 200 most recent events (read-only).

## Technical Implementation
- **Source Files:** `src/views/AdminViews.tsx` (`UsersView` lines 273–426, `AuditView` lines 431–475), `src/services/db.ts` (`hashPassword`, `logAudit`).
- **Key Functions:**
  - `handleAddUser` (`AdminViews.tsx:286`): Async SHA-256 hashes initial password, appends `User`, logs `users.created`.
  - `handleResetPass` (`AdminViews.tsx:310`): Async SHA-256 hashes `'Admin@123'`, sets `must_change: true`, logs `users.pass_reset`.
  - `logAudit(db, action, detail, email)` (`db.ts:127`): Prepends `{ at, user, action, detail }` to `db.audit` and caps array length at `200` (`slice(0, 200)`).

## Feature Dependencies
- `db.users` consumed by `LoginScreen.tsx`.
- `db.audit` populated by nearly all views and previewed (latest 6) in `DashboardView`.

## Developer Notes
- **Audit Retention Limit:** `logAudit` truncates `db.audit` at 200 entries (`db.ts:140-142`) to prevent `localStorage` quota exhaustion.
- **Missing User Controls:** `UsersView` does not currently allow toggling `user.active` (disable/enable user), editing a user's `role`, or restricting `user.branches` to a subset of branches.
