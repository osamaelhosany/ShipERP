# Developer Onboarding Guide

## 1. Prerequisites

| Tool | Recommended / Verified Version | Notes |
|---|---|---|
| **Node.js** | `v22.x` (verified on `v22.23.5`) | Required to match `@types/node: ^22.14.0` and run `tsx` / Vite tooling cleanly. |
| **Bun** | `1.x` | Recommended installer. `npm install` currently fails with `ERESOLVE` because Vite 8 wants `esbuild ^0.27/0.28` while `package.json` pins `esbuild ^0.25`. `bun install` resolves it. (`npm install --legacy-peer-deps` also works.) |
| **npm** | `10.x` (verified on `10.9.9`) | Still used to run the `package.json` scripts. |
| **Modern Browser** | Chrome / Edge / Firefox / Safari | Requires `localStorage`, ES2022, and Web Crypto API (`crypto.subtle` / HTTPS or `localhost`). |

---

## 2. Local Setup & Daily Commands

1. **Install dependencies:**
   ```bash
   bun install            # or: npm install --legacy-peer-deps
   ```
2. **Start the local development server (port 3000):**
   ```bash
   VITE_DEMO=true npm run dev
   ```
   Opens Vite dev server on `http://localhost:3000` (`--port=3000 --host=0.0.0.0`). `VITE_DEMO=true` makes a demo build; without it only the admin exists and must change the password at the first sign-in.
3. **Sign in to the workstation.** A demo build creates one user per department:

   | Email | Password | Department | Sees |
   |---|---|---|---|
   | `admin@shiperp.local` | `Admin@123` | Admin | Everything |
   | `ops@shiperp.local` | `Ops@123` | Operations | Bookings, B/Ls, SI/VGM, ACID, manifest, references, storage, fees, master data |
   | `finance@shiperp.local` | `Finance@123` | Finance | Invoices, receipts, notes, bills, treasury, banks, cheques, custodies, employee commissions, assets, ledger, period close, taxes, reports, fee approvals, master data |
   | `hr@shiperp.local` | `Hr@123` | HR | Employees, KPIs and commissions (not master data) |

   Department access is defined in `src/utils/roles.ts` (`canSeeView`, `dashboardsFor`).
4. **Type-check the codebase:**
   ```bash
   npm run lint
   ```
   *(Runs `tsc --noEmit`. Note: ESLint is not configured in `package.json`.)*
5. **Run unit tests:**
   ```bash
   npx tsx --test src/utils/*.test.ts
   ```
   *(29 test files, 147 tests, under `src/utils/`. There is no `npm test` script yet. `siForm.test.ts` needs `pdf-lib`, so install dependencies first. See [TESTING-GUIDE.md](./TESTING-GUIDE.md).)*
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
   - Operational documents are numbered with `seq(db, CODE, branchCode)` → `CODE-BRANCH-YYYY-00001`. Codes in use: `BKG`, `BL`, `INV`, `BILL`, `FEE`, `SI`, `SD`, `REF`, `UCR`, `EMP`.
   - Journals are numbered by `postEntry` in `src/utils/ledger.ts` → `PREFIX-YYYY-00001`, with the prefix taken from the journal source (`JV`, `SJ`, `RV`, `DN`, `CN`, `PJ`, `PV`, `CU`, `TV`, `BV`, `CQ`, `CM`, `FA`, `DP`, `RJ`). Receipts, debit/credit notes, custodies, vendor payments and fixed assets reuse their journal number as the document number.
   - Record every state-changing action via `logAudit(db, 'domain.action', detail, user.email)`.
4. **Database Mutation Warning:** `src/App.tsx` passes `db` and `onSaveDb(nextDb)` down to views. Always clone nested arrays/objects (e.g., `const nextBookings = db.bookings.map(...)`) instead of mutating elements inside `db` in place before calling `onSaveDb`, to prevent React state aliasing bugs.
5. **Styling:** Use Tailwind CSS utility classes and CSS custom properties (`var(--bg)`, `var(--sf)`, `var(--ink)`, `var(--mut)`, `var(--ln)`, `var(--ac)`, `var(--ac2)`, `var(--ok)`, `var(--rd)`; charts use `--viz-*`). The legacy `.card`/`.b`/`.tw`/`.tag` classes have been migrated to Tailwind; do not reintroduce them.
6. **Money in the ledger:** Never write `db.journals` directly. Call `postEntry` / `reverseEntry` from `src/utils/ledger.ts` (balanced lines in EGP, system accounts resolved with `sysAccount`). Posted journals are reversed, not edited.
7. **Dates:** Store ISO `yyyy-mm-dd`; display and type `dd/mm/yyyy` through `src/utils/dates.ts` and the `DateInput` component.
8. **Downloads:** Use `saveFile` / `saveCsv` from `src/utils/saveFile.ts` instead of creating `<a download>` links, so exports also work inside the sandboxed preview viewer.
9. **Dialogs:** Prefer inline messages. 30 legacy `window.alert`/`confirm` calls remain (see [PROJECT-ASSESSMENT.md](./PROJECT-ASSESSMENT.md)); don't add new ones.

---

## 4. Debugging & Resetting Local Data

All persisted state lives in browser `localStorage` under `shiperp.v1`.

- **Inspect live DB in DevTools Console:**
  ```js
  JSON.parse(localStorage.getItem('shiperp.v1'))
  ```
- **Reset to clean initial seed data:**
  Clear `shiperp.v1` in DevTools Application -> Local Storage (or run `localStorage.removeItem('shiperp.v1'); location.reload();`), or invoke `resetDatabase()` from `src/services/db.ts`.
- **Inspect UI preferences:** Check `shiperp.theme`, `shiperp.font`, `shiperp.dopen` (open sidebar groups) and `shiperp.dashtab` (last dashboard tab) in `localStorage`.

---

## 5. Step-by-Step: Adding a New Feature / View

1. **Data Model (`src/types/erp.ts`):** Add or extend the entity interface (extending `BaseEntity`) and add its array/map property to `ShipERPDatabase`.
2. **Seed Data & Migration Backfill (`src/services/db.ts`):** Initialize the empty array or sample records in `createInitialDatabase()`, and add backward-compatible fallback normalization inside `loadDatabase()` so existing `localStorage['shiperp.v1']` records upgrade cleanly.
3. **Pure Logic (`src/utils/<domain>.ts` & `<domain>.test.ts`):** Put formulas and posting rules in a pure module (`(db, input, user) => { db, ... }`) and add `node:test` unit tests next to it.
4. **Navigation (`src/components/Sidebar.tsx`):** Add a new key to `ViewKey`, choose a `lucide-react` icon, and register the `NavItem` in the right group.
5. **Department access (`src/utils/roles.ts`):** Add the key to `OPS_VIEWS`, `FINANCE_VIEWS`, `HR_VIEWS` or `ADMIN_ONLY_VIEWS`, and extend `roles.test.ts`. Without this the sidebar hides it and `App` sends users back to the dashboard.
6. **View Component (`src/views/`):** Create the view with a write guard for the departments allowed to change data, `seq()` or `postEntry()` for numbering, and `logAudit()` for every change.
7. **Lookups (`src/utils/masterData.ts`):** If users pick from a new list, add a `MASTER_CATEGORIES` entry and use `QuickSelect` so "+ Add new" works inline.
8. **Ledger:** If the feature moves money, post through `postEntry` and, if needed, add a system account to `SYSTEM_ACCOUNTS`.
9. **Router Wiring (`src/App.tsx`):** Import the view and render it conditionally when `currentView === '<new-key>'`.
10. **Print Template (optional):** Add a document component in `src/components/documents/` (A4 finance documents live in `FinanceDocs.tsx`) and wire it into `PrintModal`.
11. **Docs:** Add or update the feature file in `docs/FEATURES/` and the flow in `docs/USER-FLOWS/`.
