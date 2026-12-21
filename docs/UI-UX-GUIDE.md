# UI / UX & Styling Guide

## 1. Visual System & Two-Theme Architecture

ShipERP uses CSS custom properties defined in [`src/index.css`](../src/index.css) paired with Tailwind CSS v4 (`@import "tailwindcss";`). The application supports **two maritime themes**, chosen on the Appearance screen (`AdminViews.tsx` -> `AppearanceView`). The header and the login screen no longer have a theme selector.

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

### Chart colours (`--viz-*`)

The department dashboards (`DashCharts` in `src/components/`) draw only with the `--viz-*` tokens in `src/index.css`, defined for both themes: `--viz-1`…`--viz-4` for categorical series (blue, orange, green, amber), `--viz-o1`…`--viz-o5` for an ordered blue ramp (aging buckets), `--viz-grid` and `--viz-axis` for chart furniture, and `--viz-good` / status colours for good–bad meaning. Don't hard-code chart colours in views.

---

## 2. Typography

`index.html` loads four Google Fonts (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`). The default body font in `src/index.css` is `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.

`AppearanceView` (`src/views/AdminViews.tsx`) allows switching between 5 presets (`system`, `inter`, `poppins`, `ibm`, `merriweather`), storing the key in `localStorage['shiperp.font']` and mutating `document.body.style.fontFamily`.
- `src/App.tsx` restores both `shiperp.theme` and `shiperp.font` on mount (falling back to the first user's saved `prefs.font`).

---

## 3. Application Shell & Layout

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Sidebar (w-64 sticky on md+, full width stacked on <md)                 │
│  • Brand Header (logo / Ship icon + brand.name + brand.tag)             │
│  • Dashboard button                                                     │
│  • Collapsible groups (Operations, Accounting, Admin; shiperp.dopen),   │
│    Accounting split into sections (GL, Clients, Vendors, Custodies,     │
│    Treasury, Banks, Settings & reports). Items the user's department    │
│    can't open are hidden (roles.ts canSeeView).                         │
│  • Live badge counts (Bookings requested, B/Ls !released, Invoices      │
│    unpaid, ACIDs requested/issued)                                      │
├─────────────────────────────────────────────────────────────────────────┤
│ Main Viewport (flex-1 min-w-0 p-4 md:p-6 overflow-y-auto max-h-screen)  │
│  ├── Header (rounded-2xl card: View title, User, Role pill, Sign out)    │
│  └── Active View (1 of 42 ViewKey screens; App falls back to the        │
│      dashboard if the user's department can't open the key)            │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Modals & Feedback:**
  - `PrintModal.tsx`: Fixed full-screen backdrop (`z-50`, `max-w-5xl`, `max-h-[92vh]`) with Print/Save PDF and Close buttons (`.noprint`).
  - Toast banner in `App.tsx` (Tailwind, fixed position) auto-clears after `3200ms`.
  - Entry forms such as the B/L form, receipts and custodies open as large modals with numbered sections; lookups use `QuickSelect`, which offers "+ Add new" to create a master-data item without leaving the form.

---

## 4. Styling Architecture

All views use Tailwind CSS v4 utilities with the theme variables (`--bg`, `--sf`, `--ink`, `--mut`, `--ln`, `--ac`, `--ac2`, `--ok`, `--rd`, `--viz-*`). The legacy prototype classes (`.card`, `.b`, `.tw`, `.tag`, `.t-ok`, `.t-w`, `.t-r`, `#toast`) that used to leave `OperationsViews.tsx` and `AdminViews.tsx` unstyled have been migrated.

The interface is **English only**. Arabic text typed by users (names, addresses) is stored and printed as entered; CSV exports carry a UTF-8 BOM so Excel shows it correctly.

---

## 5. Print Stylesheet & Document Rendering (`src/index.css`)

- Booking confirmation, B/L and manifest print in layout A, B or C, chosen in Admin › Appearance (`PrintLayoutDocs.tsx`). All prints are English only.
- Invoices, receipt vouchers, debit/credit notes and cheque vouchers print on an A4 sheet (`A4Sheet.tsx`; finance documents in `FinanceDocs.tsx`) with amount in words (`words.ts`) and signature blocks.
- Printable documents (`BillOfLadingDoc`, `InvoiceDoc`, `BookingConfirmationDoc`, `VgmCertificateDoc`, `ManifestDoc`, `StatementDoc`, Vendor Bill slip, Tax & Financial Reports) share `.bl*` classes in `src/index.css`:
  - Always forced to high-contrast black-on-white (`background: #ffffff !important; color: #000000 !important`) regardless of Harbor Dark mode.
  - Classic maritime typography (`Georgia, serif` body with uppercase `system-ui` box labels `.bl small`).
  - `.bl .wm` renders diagonal watermarks (`DRAFT`, `NON-NEGOTIABLE COPY`, `VOID / CANCELLED`).
  - `.bl.inv` exposes `--ic` accent color variable and table styles (`.ts-striped`, `.ts-plain`, default bordered lines).
- **Print Viewport Caveat:** In `PrintModal.tsx:47`, `.print-dialog` sits inside a container with `max-h-[92vh] overflow-hidden`, and `dark:bg-zinc-900` uses Tailwind's default media/class dark selector rather than `[data-theme="harbor"]`. Long multi-page manifests or multi-copy B/Ls should be tested carefully across browsers when printing to PDF.

---

## 6. Screen Inventory (49 screens plus modals)

Added in December 2026: Admin › **Roles & permissions** (permission matrix) and **Report a problem** (tickets). Every table sorts by clicking its column headers.

Access is by department (`src/utils/roles.ts`). **Ops** = operations users, **Fin** = finance users, **HR** = HR users; admin sees everything, and a `viewer` sees every screen except HR, employee commissions and admin screens, read-only. "Write" lists who can change data on screens that have a write guard.

| Group | Sidebar label | ViewKey | Who can open | Purpose |
|---|---|---|---|---|
| — | Login | `LoginScreen.tsx` | Everyone | Email/password sign-in and forced first-login password change |
| — | Dashboard | `dashboard` | All | Tabs Export, Import, Financial, Admin (system administration + HR & personnel) with KPIs, deadline lists and charts; last tab kept in `shiperp.dashtab` |
| Operations | Shipping instructions | `shipping_inst` | Ops | SI / shipping declaration form, `.docx` and fillable PDF export/import, Containers & VGM window, transfer to booking |
| Operations | Bookings | `bookings` | Ops | Liner and charter bookings, approval, credit check, VGM |
| Operations | Bills of lading | `bls` | Ops | 7-section B/L form with container lines, draft → approved → issued → released, release check on every invoice and debit note of the shipment, admin override with reason |
| Operations | Manifest | `manifest` | Ops | Voyage grouping, cargo and DG manifest, Nafeza filing status |
| Operations | Manifest reports | `manifestreports` | Ops | Manifest summaries by voyage, port and status |
| Operations | NAFEZA ACID | `acid` | Ops | 19-digit ACID, CargoX documents, deadline alerts, delivery-order steps |
| Operations | UCR tracking | `ucr` | Ops | WCO UCR records (no write guard) |
| Operations | References | `refs` | Ops | Shipment files linking bookings, B/Ls, invoices and costs (no write guard) |
| Operations | Container storage | `storage` | Ops | Gate-in/out, vessel and repair moves per container (ISO 6346) |
| Operations | Amend & cancel fees | `fees` | Ops, Fin (approve and invoice: finance, admin) | Amendment and cancellation fees by manifest timing |
| Import | Import files | `imp_files` | Ops | Import files from pre-alert to close, stage tracker, containers, holds, deposit, prints |
| Import | Delivery orders & release | `imp_do` | Ops | D/O checklist, D/O number and validity, gate pass |
| Import | Demurrage & detention | `imp_dnd` | Ops | D&D clocks per container, tiers, last free day, D&D invoice |
| Import | Import dashboard | `imp_reports` | Ops | Import KPIs, pipeline, alerts, arrivals, TEU by port |
| Import | Import rates | `imp_rates` | Ops | Import tariff (same list as All categories › Import department) |
| Accounting › GL | Chart of accounts | `accounting` | Fin | Account tree, journals, manual JV, reversals, trial balance, period close |
| Accounting › Clients | Clients & agents | `clients` | Fin | Client and agent directory, credit terms |
| Accounting › Clients | Invoices | `invoices` | Fin | VAT invoices with dated FX, posted to the ledger |
| Accounting › Clients | Receipts, debit & credit notes | `receipts` | Fin | Receipts allocated to invoices, debit and credit notes |
| Accounting › Clients | Client statements / Agent statements | `stmt` / `agstmt` | Fin | Ledger-based statements with aging |
| Accounting › Clients | Client & agent reports | `arreports` | Fin | Balances and aging buckets |
| Accounting › Vendors | Vendors / Bills & payments / Vendor reports | `vendors` / `bills` / `apreports` | Fin | Vendor directory, bills, payments, AP balances |
| Accounting › Custodies | Employee custodies | `custody` | Fin | Cash advances, expense settlement, returns |
| Accounting › Custodies | Employee commissions | `commissions` | Fin | Pay and undo payment of commissions HR has approved |
| Accounting › Treasury | Treasury general ledger | `treasury` | Fin | Cash-box day book per currency |
| Accounting › Banks | Banks / Bank reconciliation / Cheques / Deposits & withdrawals / Bank statements | `banks` / `bankrec` / `cheques` / `banktx` / `bankstmt` | Fin | Bank accounts, reconciliation lock, cheque books and life cycle, charges and transfers, statements |
| Accounting › Settings & reports | Currencies & FX rates / Tax rates / Tax reports / Financial reports / Invoice layout | `rates` / `taxrates` / `taxreports` / `finreports` / `invlayout` | Fin | Dated FX, dated tax rates, VAT return from the VAT accounts, ledger P&L / balance sheet / trial balance, invoice design |
| (route only) | Direct costs / Reference profitability | `costs` / `refreport` | Fin | Cost entry per reference (no write guard) and profit per reference |
| Admin | HR, KPIs & commissions | `hr` | HR (accrue and approve commissions; payment is in Accounting › Employee commissions) | Employees, documents, KPI scorecards, commissions |
| Admin | All categories | `masters` | Ops, Fin | Every master-data list (ports, vessels, container types, IMDG, departments, …) |
| Admin | Appearance | `appearance` | All | Theme and font |
| Admin | Company profile / Branches / Users / Audit log | `company` / `branches` / `users` / `audit` | Admin only | Company data, branches, users and roles, last 200 audit events |

Modals: print preview (`PrintModal.tsx`), Containers & VGM window, B/L form, receipt / note / custody / cheque entry forms.

---

## 7. Responsive & Accessibility Notes

- **Layout audit (13 December 2026, 1366 / 1920 / 390 px):** on phones wide tables scroll inside their card instead of widening the page (custodies, banks, bank reconciliation, deposits, tax rates, statements, import dashboard) and toolbars wrap; the invoice designer stacks below 1280 px; import tables keep numbers, dates and routes on one line with icon actions; the container storage form sits above the history table below 1536 px.

- **Responsive Breakpoints:** Desktop uses side-by-side layout (`md:flex-row`, sticky `w-64` sidebar); narrow screens (`<md`) stack the sidebar vertically above `main` (`flex-col`). Forms rely on `grid-cols-1 sm:grid-cols-*` or `md:grid-cols-*`.
- **Accessibility Gaps:** Several icon-only action buttons (e.g., modal close `<button>` in `PrintModal.tsx:37`, reconciliation checkbox buttons in `AccountingView.tsx`) lack `aria-label` attributes, and 30 native `window.alert`/`window.confirm` calls remain in seven views (finance extras, invoices, B/Ls, bills, bookings, ACID, fees) instead of accessible inline messages.

## 8. Dates

Every date a user sees, types, prints or exports is `dd/mm/yyyy`, with no time.

- Show a date with `fmtDate()` (or `fmtDateOr(v, '-')`) from `src/utils/dates.ts`. It accepts a plain ISO date, a stored `YYYY-MM-DDTHH:mm` value or a full ISO timestamp and never prints the time.
- Enter a date with `<DateInput>` from `src/components/DateInput.tsx`, never `<input type="date">` or `type="datetime-local"` (the browser shows those in its own locale, e.g. mm/dd/yyyy). It types as dd/mm/yyyy, has a calendar button, and its `onChange` gives the ISO value in `e.target.value`.
- Storage stays ISO (`YYYY-MM-DD`) so sorting, range filters and Nafeza / ACI interchange keep working. Older records that hold a time keep it until the field is edited; screens and prints ignore it.
- Date-only deadlines (cut-offs) count as passed from the next day: use `isDayPast()`.
- Download file names keep `YYYY-MM-DD` because `/` is not allowed in file names.
- The manifest's separate "Arrival time" field stays, because the Nafeza e-manifest needs it.
