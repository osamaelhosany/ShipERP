# UI / UX & Styling Guide

## 1. Visual System & Two-Theme Architecture

ShipERP uses CSS custom properties defined in [`src/index.css`](../src/index.css) paired with Tailwind CSS v4 (`@import "tailwindcss";`). The application supports **two maritime themes**, toggled via the Header dropdown (`Header.tsx`), Login screen (`LoginScreen.tsx`), or Appearance settings (`AdminViews.tsx` -> `AppearanceView`):

| Token | Ocean Light (`ocean`, default) | Harbor Dark (`harbor`) | Semantic Role |
|---|---|---|---|
| `--bg` | `#eaf1f6` | `#0b1520` | Page viewport background |
| `--sf` | `#ffffff` | `#13232f` | Card, modal, header, and input surfaces |
| `--ink` | `#10263a` | `#e8f0f6` | Primary text |
| `--mut` | `#5a7083` | `#8fa6b6` | Muted labels, secondary text |
| `--ln` | `#d5e0e9` | `#223a4c` | Borders & dividers |
| `--ac` | `#0f6cbd` | `#4aa3e0` | Primary brand accent & CTA buttons |
| `--ac2` | `#f08a24` | `#f5a04a` | Secondary/warning accent & badges |
| `--ok` | `#1f8a5b` | `#4cc38a` | Positive status & release badges |
| `--rd` | `#c0392b` | `#f1766b` | Error, overdue & destructive states |
| `--nav` | `#0b2a45` | `#07111a` | Sidebar background |
| `--nav2` | `#0f4c75` | `#0c2234` | Secondary nav surface token |
| `--navt` | `#cfe3f2` | `#b8cddc` | Sidebar text |
| `--onac` | `#ffffff` | `#ffffff` | Text on primary accent fills |

Theme selection writes `localStorage['shiperp.theme']` (`'ocean'` or `'harbor'`) and sets `document.documentElement.setAttribute('data-theme', theme)`.

---

## 2. Typography

`index.html` loads four Google Fonts (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`). The default body font in `src/index.css` is `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.

`AppearanceView` (`src/views/AdminViews.tsx`) allows switching between 5 presets (`system`, `inter`, `poppins`, `ibm`, `merriweather`), storing the key in `localStorage['shiperp.font']` and mutating `document.body.style.fontFamily`.
- **Known Limitation:** `src/App.tsx` restores `shiperp.theme` on mount, **but does not restore `shiperp.font` on reload**, so custom font selections reset to system sans after refreshing.

---

## 3. Application Shell & Layout

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Sidebar (w-64 sticky on md+, full width stacked on <md)                 │
│  • Brand Header (logo / Ship icon + brand.name + brand.tag)             │
│  • Dashboard button                                                     │
│  • Collapsible Departments (Operations, Accounting, Admin; shiperp.dopen)│
│  • Live badge counts (Bookings requested, B/Ls !released, Invoices unpaid,│
│    ACIDs requested/issued)                                              │
├─────────────────────────────────────────────────────────────────────────┤
│ Main Viewport (flex-1 min-w-0 p-4 md:p-6 overflow-y-auto max-h-screen)  │
│  ├── Header (rounded-2xl card: View title, Branch selector, Theme, User,│
│  │           Role pill, Sign out)                                       │
│  └── Active View (1 of 26 ViewKey components)                           │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Modals & Feedback:**
  - `PrintModal.tsx`: Fixed full-screen backdrop (`z-50`, `max-w-5xl`, `max-h-[92vh]`) with Print/Save PDF and Close buttons (`.noprint`).
  - Toast banner (`App.tsx:241`): `<div id="toast" ...>{toastMessage}</div>` auto-clears after `3200ms`.

---

## 4. Known Styling Defect: Missing Legacy Utility Classes

Several views ported from the legacy prototype (`OperationsViews.tsx`, `FinanceExtraViews.tsx`, `EntityViews.tsx`, `AdminViews.tsx`, `AccountingView.tsx`, and the `#toast` banner in `App.tsx`) still reference CSS classes from `/public/assets/aistudio/ShipERP_4_66db9365.html` that **do not exist in `src/index.css`**:

- `.card` (container card padding, border, surface background, radius)
- `.b` (primary accent submit buttons)
- `.tw` (horizontal scroll table wrapper & cell borders)
- `.tag`, `.t-ok`, `.t-w`, `.t-r` (status pills / badges)
- `#toast` (fixed bottom/top floating positioning for toast notifications)

In contrast, views built directly with Tailwind utilities (`LoginScreen.tsx`, `DashboardView.tsx`, `BookingsView.tsx`, `BlsView.tsx`, `ManifestView.tsx`, `AcidView.tsx`, `InvoicesView.tsx`, `StatementsView.tsx`) render their full styling reliably. Restoring `.card`, `.b`, `.tw`, `.tag*`, and `#toast` rules to `src/index.css` (or migrating those views to Tailwind utilities) is an immediate high-priority visual fix.

---

## 5. Print Stylesheet & Document Rendering (`src/index.css`)

- Printable documents (`BillOfLadingDoc`, `InvoiceDoc`, `BookingConfirmationDoc`, `ManifestDoc`, `StatementDoc`) share `.bl*` classes in `src/index.css`:
  - Always forced to high-contrast black-on-white (`background: #ffffff !important; color: #000000 !important`) regardless of Harbor Dark mode.
  - Classic maritime typography (`Georgia, serif` body with uppercase `system-ui` box labels `.bl small`).
  - `.bl .wm` renders diagonal watermarks (`DRAFT`, `NON-NEGOTIABLE COPY`, `VOID / CANCELLED`).
  - `.bl.inv` exposes `--ic` accent color variable and table styles (`.ts-striped`, `.ts-plain`, default bordered lines).
- **Print Viewport Caveat:** In `PrintModal.tsx:47`, `.print-dialog` sits inside a container with `max-h-[92vh] overflow-hidden` (`PrintModal.tsx:21`), and `dark:bg-zinc-900` uses Tailwind's default media/class dark selector rather than `[data-theme="harbor"]`. Long multi-page manifests or multi-copy B/Ls should be tested carefully across browsers when printing to PDF.

---

## 6. Screen Inventory (28 Screens & Modals)

| # | Screen / Modal | Component / ViewKey | Access / Scope | Primary UI Purpose |
|---|---|---|---|---|
| 1 | Login & Password Reset | `LoginScreen.tsx` | Unauthenticated | Email/password auth, first-login reset, pre-login theme toggle |
| 2 | Print Preview Modal | `PrintModal.tsx` | Global modal | Preview & print B/L, Invoice, Booking Advice, Manifest, Statement |
| 3 | Operations Control Center | `DashboardView` (`dashboard`) | All | Branch KPIs, pending alerts, quick navigation |
| 4 | Bookings Workspace | `BookingsView` (`bookings`) | All (write: `admin`, `ops`) | Liner/charter booking CRUD, confirm/invoice trigger, credit check |
| 5 | Bills of Lading & Release | `BlsView` (`bls`) | All (write: `admin`, `ops`) | B/L lifecycle (`draft` -> `approved` -> `issued` -> `released`), copies |
| 6 | Sea Cargo & DG Manifest | `ManifestView` (`manifest`) | All | Voyage grouping, editable voyage metadata, cargo & DG manifests |
| 7 | Nafeza ACID Tracking | `AcidView` (`acid`) | All (write: `admin`, `ops`) | 19-digit ACID validation, 48h/72h deadline alerts, 8-stage pipeline |
| 8 | UCR Tracking | `UcrView` (`ucr`) | All | Filter active/closed WCO UCR records and toggle status |
| 9 | Operational References | `ReferencesView` (`refs`) | All | Create/list `REF-...` shipment files & link to profitability |
| 10 | Container Storage & Yard | `StorageView` (`storage`) | All | Record gate-in/out/vessel/repair moves & view history |
| 11 | Amend & Cancel Fees | `FeesView` (`fees`) | All | Log operational fees & cancel bookings (purging unpaid invoices) |
| 12 | Tax Invoices & Receivables | `InvoicesView` (`invoices`) | All (write: `admin`, `finance`) | Create itemized VAT invoices, settle payments, print invoices |
| 13 | Client Statements | `StatementsView` (`stmt`) | All | Customer aging & ledger balance preview/print |
| 14 | Agent Statements | `StatementsView` (`agstmt`) | All | Agent-scoped aging & ledger statement preview/print |
| 15 | Direct Operational Costs | `CostsView` (`costs`) | All | Record vendor costs linked to bookings/references |
| 16 | Accounting & Reconciliation | `AccountingView` (`accounting`) | All | Accounts summary, Cash/Bank journal vouchers, bank rec, aging tab |
| 17 | Reference Profitability | `RefReportView` (`refreport`) | All | Multi-currency EGP net profit matrix per reference file |
| 18 | Exchange Rates & FX Calc | `RatesView` (`rates`) | All | Maintain FX rates vs EGP + live conversion calculator |
| 19 | Invoice Layout Customizer | `InvLayoutView` (`invlayout`) | All | Edit tax invoice branding, accent colors, stamps, paper size |
| 20 | Commercial Clients | `ClientsView` (`clients`) | All | Add & list shippers/customers with booking counts |
| 21 | Maritime Vendors | `VendorsView` (`vendors`) | All | Add & list port/haulage/depot vendors & incurred costs |
| 22 | HR Roster & KPI Bonuses | `HrView` (`hr`) | `admin`, `hr` | Employee onboarding, doc expiry alerts (`<=30d`), KPI display |
| 23 | Master Data Catalogs | `MastersView` (`masters`) | All | Tabbed read-only reference lists for Ports, Vessels, IMDG classes |
| 24 | Appearance & Themes | `AppearanceView` (`appearance`) | All | Switch Ocean Light / Harbor Dark & interface typography font |
| 25 | Company Profile | `CompanyView` (`company`) | `admin` | Edit legal carrier name, address, phone, email, tax number |
| 26 | Branches Management | `BranchesView` (`branches`) | `admin` | Add & list operational branches with UN/LOCODE |
| 27 | Users & RBAC | `UsersView` (`users`) | `admin` | Create users, assign roles, reset passwords to `Admin@123` |
| 28 | Immutable Audit Log | `AuditView` (`audit`) | `admin` | View latest 200 chronological system/user audit events |

---

## 7. Responsive & Accessibility Notes

- **Responsive Breakpoints:** Desktop uses side-by-side layout (`md:flex-row`, sticky `w-64` sidebar); narrow screens (`<md`) stack the sidebar vertically above `main` (`flex-col`). Forms rely on `grid-cols-1 sm:grid-cols-*` or `md:grid-cols-*`.
- **Accessibility Gaps:** Several icon-only action buttons (e.g., modal close `<button>` in `PrintModal.tsx:37`, reconciliation checkbox buttons in `AccountingView.tsx`) lack `aria-label` attributes, and native `window.alert`/`window.confirm` dialogs are used in four operational/finance views instead of accessible inline modals.
