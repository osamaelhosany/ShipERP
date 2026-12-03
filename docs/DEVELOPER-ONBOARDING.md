# Developer Onboarding Guide

## 1. Prerequisites

| Tool | Recommended / Verified Version | Notes |
|---|---|---|
| **Node.js** | `v22.x` (verified on `v22.23.5`) | Required to match `@types/node: ^22.14.0` and run `tsx` / Vite tooling cleanly. |
| **npm** | `10.x` (verified on `10.9.9`) | Standard package manager for `package.json`. |
| **Modern Browser** | Chrome / Edge / Firefox / Safari | Requires `localStorage`, ES2022, and Web Crypto API (`crypto.subtle` / HTTPS or `localhost`). |

---

## 2. Local Setup & Daily Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start the local development server (port 3000):**
   ```bash
   npm run dev
   ```
   Opens Vite dev server on `http://localhost:3000` (`--port=3000 --host=0.0.0.0`).
3. **Sign in to the workstation:**
   - Default email: `admin@shiperp.local`
   - Default password: `Admin@123`
4. **Type-check the codebase:**
   ```bash
   npm run lint
   ```
   *(Runs `tsc --noEmit`. Note: ESLint is not configured in `package.json`.)*
5. **Run unit tests:**
   ```bash
   npx tsx --test src/utils/calculations.test.ts
   ```
   *(You can also run `node --test src/utils/calculations.test.ts` on Node v22.18+ with native type-stripping, or `tsx` across Node `v22.x`.)*
6. **Build production bundle:**
   ```bash
   npm run build
   npm run preview
   ```

---

## 3. Coding Conventions & Patterns

1. **TypeScript Strictly Typed Models:** Define and update entity interfaces in `src/types/erp.ts`. Always run `npm run lint` (`tsc --noEmit`) after edits.
2. **Monetary Arithmetic (`toMinor` / `fromMinor`):** Never perform floating-point arithmetic on currency strings directly in views. Always convert strings to minor integer units (`toMinor`), perform integer math, and format back with `fromMinor`.
3. **Document Sequence & Audit Discipline:**
   - Generate document IDs using `seq(db, CODE, branchCode)` (`BKG`, `BL`, `INV`, `BILL`, `PV`, `SI`, `SD`, `REF`, `UCR`, `EMP`, `JV`, `REC`).
   - Record every state-changing action via `logAudit(db, 'domain.action', detail, user.email)`.
4. **Database Mutation Warning:** `src/App.tsx` passes `db` and `onSaveDb(nextDb)` down to views. Always clone nested arrays/objects (e.g., `const nextBookings = db.bookings.map(...)`) instead of mutating elements inside `db` in place before calling `onSaveDb`, to prevent React state aliasing bugs.
5. **Styling:** Use Tailwind CSS utility classes and CSS custom properties (`var(--bg)`, `var(--sf)`, `var(--ink)`, `var(--mut)`, `var(--ln)`, `var(--ac)`, `var(--ac2)`, `var(--ok)`, `var(--rd)`). See [`UI-UX-GUIDE.md`](./UI-UX-GUIDE.md) regarding unstyled legacy `.card`/`.b`/`.tw`/`.tag` selectors still present in `OperationsViews.tsx` and `AdminViews.tsx`.

---

## 4. Debugging & Resetting Local Data

All persisted state lives in browser `localStorage` under `shiperp.v1`.

- **Inspect live DB in DevTools Console:**
  ```js
  JSON.parse(localStorage.getItem('shiperp.v1'))
  ```
- **Reset to clean initial seed data:**
  Clear `shiperp.v1` in DevTools Application -> Local Storage (or run `localStorage.removeItem('shiperp.v1'); location.reload();`), or invoke `resetDatabase()` from `src/services/db.ts`.
- **Inspect UI preferences:** Check `shiperp.theme`, `shiperp.font`, and `shiperp.dopen` in `localStorage`.

---

## 5. Step-by-Step: Adding a New Feature / View

1. **Data Model (`src/types/erp.ts`):** Add or extend the entity interface (extending `BaseEntity`) and add its array/map property to `ShipERPDatabase`.
2. **Seed Data & Migration Backfill (`src/services/db.ts`):** Initialize the empty array or sample records in `createInitialDatabase()`, and add backward-compatible fallback normalization inside `loadDatabase()` so existing `localStorage['shiperp.v1']` records upgrade cleanly.
3. **Pure Logic (`src/utils/calculations.ts` & `calculations.test.ts`):** Extract any new financial/operational formulas as pure functions and add `node:test` unit tests.
4. **Navigation (`src/components/Sidebar.tsx`):** Add a new key to `ViewKey`, choose a `lucide-react` icon, and register the `NavItem` under `Operations`, `Accounting`, or `Admin` (setting `adminOnly` or `hrOnly` if restricted).
5. **View Component (`src/views/`):** Create the React functional view enforcing `user.role` permissions, `selectedBranch` filtering, `seq()`, and `logAudit()`.
6. **Router Wiring (`src/App.tsx`):** Import the view and render it conditionally when `currentView === '<new-key>'`.
7. **Print Template (optional):** Add a `.bl` document component in `src/components/documents/` and wire a print handler into `PrintModal` in `src/App.tsx`.
