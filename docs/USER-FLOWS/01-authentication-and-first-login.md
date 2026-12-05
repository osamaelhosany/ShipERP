# WF-01: Sign-in, First-Login Password Change and Department Landing

## 1. Business Purpose
Ensure only active, authenticated users access ShipERP and require newly provisioned or password-reset accounts (`must_change: true`) to set a private password before entering the workspace.

## 2. Starting Point
- Application loads in `src/App.tsx`; `loadDatabase()` initializes or restores `localStorage['shiperp.v1']`.
- Because `currentUser` defaults to `null`, `LoginScreen` (`src/components/LoginScreen.tsx`) is rendered.

## 3. Step-by-Step Flow

```mermaid
flowchart TD
    A[App Mounts -> loadDatabase] --> B{db loaded?}
    B -- No --> L[Show Loading Spinner]
    B -- Yes --> C{currentUser set?}
    C -- No --> D[Render LoginScreen]
    D --> E[User enters email + password & clicks Sign In]
    E --> F[hashPassword via SHA-256 'shiperp:' + password]
    F --> G{User exists & active & hash matches?}
    G -- No --> H[Show inline error message]
    G -- Yes --> I{user.must_change === true?}
    I -- No --> J[onLoginSuccess -> Department dashboard for the role]
    I -- Yes --> K[Render New Password Form]
    K --> M{newPassword.length >= 8?}
    M -- No --> N[Show min-length error]
    M -- Yes --> O[Hash newPassword -> Update db.users & must_change=false]
    O --> P[saveDatabase -> localStorage]
    P --> J
```

1. **User Provisioning (Admin):** In `UsersView`, Admin creates a user (`must_change: true`, initial password pre-filled with a random one-time password), changes a role inline, enables / disables a user, or resets an existing user's password to a new random one-time password shown once on the Users screen (`must_change: true`). The last active admin cannot be demoted or disabled.
2. **Sign In:** User enters email & password in `LoginScreen`. `handleLogin` trims/lowercases email, verifies `user.active`, hashes password via `hashPassword()`, and compares against `user.pass`.
3. **Forced Rotation (Alternative Path):** If `user.must_change` is `true`, `LoginScreen` switches to the **Save New Password & Enter** form (`minLength={8}`).
4. **Workspace Entry:** `App` sets `currentUser`, displays toast `"Welcome back, {user.name}!"`, and renders `Sidebar`, `Header`, and `DashboardView`. The dashboard shows the department tabs the role may open (`dashboardsFor`): admin gets Operations, Finance and HR; `ops` / `viewer` Operations; `finance` Finance; `hr` HR. The sidebar shows only the role's department screens (`canSeeView`).
   - **Demo sign-ins** (demo build only, `VITE_DEMO=true`; listed on the login card, click to fill): `admin@shiperp.local` / `Admin@123`, `ops@shiperp.local` / `Ops@123`, `finance@shiperp.local` / `Finance@123`, `hr@shiperp.local` / `Hr@123`.
5. **Sign Out:** Clicking **Sign out** in `Header` resets `currentUser` to `null` and the view to the dashboard (page refresh also returns to `LoginScreen`).
6. **Out-of-department screen:** if the current view is not allowed for the role, `App` switches to the dashboard.

## 4. APIs & Integrations
- **None (Local Only):** Uses Web Crypto `crypto.subtle.digest('SHA-256', ...)` and `localStorage['shiperp.v1']`.

## 5. Error & Recovery Scenarios
- **Inactive or Non-existent User:** Displays `"Invalid email or inactive user account."`. Admin must provision the account in `UsersView`.
- **Incorrect Password:** Displays `"Email or password is incorrect."`. Admin can click **Reset Pass** in `UsersView` to issue a one-time password.
- **Browser `crypto.subtle` Unavailable (Non-HTTPS Context):** `hashPassword` transparently falls back to deterministic integer hashing (`fallback_*`). Note: hashes generated under `fallback_*` will not match SHA-256 hashes seeded under HTTPS.
