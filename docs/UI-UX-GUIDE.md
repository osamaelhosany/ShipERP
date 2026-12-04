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

## 4. Styling Architecture & Remaining Legacy Views

`AccountingView.tsx`, `EntityViews.tsx`, `FinanceExtraViews.tsx`, `ShippingInstructionView.tsx`, `BillsView.tsx`, and `FinancialReportsView.tsx` have been migrated to full Tailwind CSS utility classes using the `--bg`, `--sf`, `--ink`, `--mut`, `--ln`, `--ac`, `--ac2`, `--ok`, and `--rd` theme variables.

Two remaining legacy view modules (`OperationsViews.tsx` and `AdminViews.tsx`) plus the `#toast` banner in `src/App.tsx` still reference legacy prototype classes (`.card`, `.b`, `.tw`, `.tag`, `.t-ok`, `.t-w`, `.t-r`, and `#toast`) from `/public/assets/aistudio/ShipERP_4_66db9365.html` that are not defined in `src/index.css`. Migrating `OperationsViews.tsx`, `AdminViews.tsx`, and `#toast` to Tailwind utilities will eliminate the remaining unstyled legacy surfaces.

---

## 5. Print Stylesheet & Document Rendering (`src/index.css`)

- Printable documents (`BillOfLadingDoc`, `InvoiceDoc`, `BookingConfirmationDoc`, `VgmCertificateDoc`, `ManifestDoc`, `StatementDoc`, Vendor Bill slip, Tax & Financial Reports) share `.bl*` classes in `src/index.css`:
  - Always forced to high-contrast black-on-white (`background: #ffffff !important; color: #000000 !important`) regardless of Harbor Dark mode.
  - Classic maritime typography (`Georgia, serif` body with uppercase `system-ui` box labels `.bl small`).
  - `.bl .wm` renders diagonal watermarks (`DRAFT`, `NON-NEGOTIABLE COPY`, `VOID / CANCELLED`).
  - `.bl.inv` exposes `--ic` accent color variable and table styles (`.ts-striped`, `.ts-plain`, default bordered lines).
- **Print Viewport Caveat:** In `PrintModal.tsx:47`, `.print-dialog` sits inside a container with `max-h-[92vh] overflow-hidden`, and `dark:bg-zinc-900` uses Tailwind's default media/class dark selector rather than `[data-theme="harbor"]`. Long multi-page manifests or multi-copy B/Ls should be tested carefully across browsers when printing to PDF.

---

## 6. Screen Inventory (33 Screens & Modals)

| # | Screen / Modal | Component / ViewKey | Access / Scope | Primary UI Purpose |
|---|---|---|---|---|
| 1 | Login & Password Reset | `LoginScreen.tsx` | Unauthenticated | Email/password auth, first-login reset, pre-login theme toggle |
| 2 | Print Preview Modal | `PrintModal.tsx` | Global modal | Preview & print B/L, Invoice, Bill, Booking Advice, VGM Cert, Manifest, Statement, Reports |
| 3 | Client VGM Data Modal | `BookingsView.tsx` | `ops`, `admin` | Collect SOLAS VGM weighing method, container weights/seals & signatory post-submission |
| 4 | Operations Control Center | `DashboardView` (`dashboard`) | All | Branch KPIs, pending alerts, quick navigation |
| 5 | Shipping Instructions & Declarations | `ShippingInstructionView` (`shipping_inst`) | All (write: `admin`, `ops`) | Pre-booking SI/Declaration form, `.docx` export, saved drafts, transfer to Bookings |
| 6 | Bookings Workspace | `BookingsView` (`bookings`) | All (write: `admin`, `ops`) | Liner/charter CRUD, `.docx` SI upload/auto-fill, Submit vs Submit & Approve, VGM trigger |
| 7 | Bills of Lading & Release | `BlsView` (`bls`) | All (write: `admin`, `ops`) | B/L lifecycle (`draft` -> `approved` -> `issued` -> `released`), copies |
| 8 | Sea Cargo & DG Manifest | `ManifestView` (`manifest`) | All | Voyage grouping, editable voyage metadata, cargo & DG manifests |
| 9 | Nafeza ACID Tracking | `AcidView` (`acid`) | All (write: `admin`, `ops`) | 19-digit ACID validation, 48h/72h deadline alerts, 8-stage pipeline |
| 10 | UCR Tracking | `UcrView` (`ucr`) | All | Filter active/closed WCO UCR records and toggle status |
| 11 | Operational References | `ReferencesView` (`refs`) | All | Create/list `REF-...` shipment files & link to profitability |
| 12 | Container Storage & Yard | `StorageView` (`storage`) | All | Record gate-in/out/vessel/repair moves & view history |
| 13 | Amend & Cancel Fees | `FeesView` (`fees`) | All | Log operational fees & cancel bookings (purging unpaid invoices) |
| 14 | 1. Vendors Management | `VendorsView` (`vendors`) | All (write: `admin`, `finance`, `ops`) | Vendors List, Create/Edit/Delete Vendor, Vendors Spend & Payables Reports |
| 15 | 2. Clients & Agents | `ClientsView` (`clients`) | All (write: `admin`, `finance`, `ops`) | Clients & Agents List, Create/Edit/Delete, Clients/Agents Reports & Statement |
| 16 | 3. Chart of Accounts | `AccountingView` (`accounting`) | All (write: `admin`, `finance`) | COA CRUD + 6 Account Types, Daily Journal, Bank & Boxes Reconciliation, Aging |
| 17 | 4. Invoices & Receivables | `InvoicesView` (`invoices`) | All (write: `admin`, `finance`) | Create itemized VAT invoices with dated FX rate, settle payments, print invoices |
| 18 | 5. Vendor Bills & Payables | `BillsView` (`bills`) | All (write: `admin`, `finance`) | Create/edit/delete Vendor Bills, Pay Bill modal (`PV-*`), Direct Costs tab |
| 19 | 6. Currencies & FX Rates | `RatesView` (`rates`) | All (write: `admin`, `finance`) | Currencies List + Date-by-Date Exchange Rate history + Dated FX Calculator |
| 20 | 7. Taxes Reports | `TaxesReportView` (`taxreports`) | All | Output VAT, creditable Input VAT, Net VAT Payable/Credit, Corp Tax summary |
| 21 | 8. Financial Reports | `FinancialReportsView` (`finreports`) | All | Income Statement (P&L), Balance Sheet, Trial Balance, Reference Profitability |
| 22 | Invoice Layout Customizer | `InvLayoutView` (`invlayout`) | All | Edit tax invoice branding, accent colors, stamps, paper size |
| 23 | Client Statements (Route) | `StatementsView` (`stmt`) | All | Standalone customer aging & ledger balance preview/print |
| 24 | Agent Statements (Route) | `StatementsView` (`agstmt`) | All | Standalone agent-scoped aging & ledger statement preview/print |
| 25 | Direct Operational Costs (Route) | `CostsView` (`costs`) | All | Standalone vendor cost entry & consolidated EGP list |
| 26 | Reference Profitability (Route) | `RefReportView` (`refreport`) | All | Standalone multi-currency EGP net profit matrix per reference file |
| 27 | HR Roster & KPI Bonuses | `HrView` (`hr`) | `admin`, `hr` | Employee onboarding, doc expiry alerts (`<=30d`), KPI display |
| 28 | Master Data Catalogs | `MastersView` (`masters`) | All | Tabbed read-only reference lists for Ports, Vessels, IMDG classes |
| 29 | Appearance & Themes | `AppearanceView` (`appearance`) | All | Switch Ocean Light / Harbor Dark & interface typography font |
| 30 | Company Profile | `CompanyView` (`company`) | `admin` | Edit legal carrier name, address, phone, email, tax number |
| 31 | Branches Management | `BranchesView` (`branches`) | `admin` | Add & list operational branches with UN/LOCODE |
| 32 | Users & RBAC | `UsersView` (`users`) | `admin` | Create users, assign roles, reset passwords to `Admin@123` |
| 33 | Immutable Audit Log | `AuditView` (`audit`) | `admin` | View latest 200 chronological system/user audit events |

---

## 7. Responsive & Accessibility Notes

- **Responsive Breakpoints:** Desktop uses side-by-side layout (`md:flex-row`, sticky `w-64` sidebar); narrow screens (`<md`) stack the sidebar vertically above `main` (`flex-col`). Forms rely on `grid-cols-1 sm:grid-cols-*` or `md:grid-cols-*`.
- **Accessibility Gaps:** Several icon-only action buttons (e.g., modal close `<button>` in `PrintModal.tsx:37`, reconciliation checkbox buttons in `AccountingView.tsx`) lack `aria-label` attributes, and native `window.alert`/`window.confirm` dialogs are used in four operational/finance views instead of accessible inline modals.

## Dates

Every date a user sees, types, prints or exports is `dd/mm/yyyy`, with no time.

- Show a date with `fmtDate()` (or `fmtDateOr(v, '-')`) from `src/utils/dates.ts`. It accepts a plain ISO date, a stored `YYYY-MM-DDTHH:mm` value or a full ISO timestamp and never prints the time.
- Enter a date with `<DateInput>` from `src/components/DateInput.tsx`, never `<input type="date">` or `type="datetime-local"` (the browser shows those in its own locale, e.g. mm/dd/yyyy). It types as dd/mm/yyyy, has a calendar button, and its `onChange` gives the ISO value in `e.target.value`.
- Storage stays ISO (`YYYY-MM-DD`) so sorting, range filters and Nafeza / ACI interchange keep working. Older records that hold a time keep it until the field is edited; screens and prints ignore it.
- Date-only deadlines (cut-offs) count as passed from the next day: use `isDayPast()`.
- Download file names keep `YYYY-MM-DD` because `/` is not allowed in file names.
- The manifest's separate "Arrival time" field stays, because the Nafeza e-manifest needs it.
