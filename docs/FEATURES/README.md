# Features Catalog

This directory documents every feature implemented in ShipERP, grouped by department. Each document covers business purpose, user experience, technical implementation, dependencies, developer notes and known domain gaps.

*Last reviewed: 15 December 2026, against `main` at `adcf208` (Import operations department, PR #38).*

---

## Access model in one paragraph
Screens are grouped into departments: Operations, Import, Accounting, Customers & agents, Vendors and Admin. `admin` sees everything; `ops` sees Operations and Import screens; `finance` sees the Accounting, Customers & agents and Vendors screens; both also see **All categories**. `hr` sees only HR. `viewer` sees every working screen except HR and the admin screens, read-only. Dashboard and Appearance are open to everyone; Company profile, Branches, Users, Roles & permissions and Audit log are admin only; Report a problem is open to everyone. Since PR 44 roles are data: admin can edit a built-in role or create custom roles screen by screen (FEAT-23). Rules live in `src/utils/roles.ts` (`canSeeView`) and are applied by the sidebar and by `App.tsx`, which sends a user who lands on a screen outside their department back to the dashboard. Write buttons are further limited inside each screen (see *Write roles*).

## Feature inventory

### Shell & dashboards
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-01 | Sign-in, forced password change, demo sign-ins | `LoginScreen.tsx`, `App.tsx` | n/a | Implemented (client-only session) | [01](./01-authentication-and-session.md) |
| FEAT-02 | Department dashboards (Operations, Import operations, Finance, HR) | `DashboardView.tsx`, `utils/dashboard.ts` | n/a | Implemented | [02](./02-dashboard-control-center.md) |

### Operations
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-26 | Shipping instructions / declarations (PDF, .docx) & SOLAS VGM | `ShippingInstructionView.tsx`, `BookingContainersModal.tsx` | admin, ops | Implemented | [26](./26-shipping-instructions-and-vgm.md) |
| FEAT-03 | Liner & charter bookings, Containers & VGM | `BookingsView.tsx` | admin, ops | Implemented | [03](./03-bookings-management.md) |
| FEAT-04 | Bills of lading: sectioned form, lifecycle, release gate | `BlForm.tsx`, `BlsView.tsx`, `utils/release.ts` | admin, ops | Implemented | [04](./04-bills-of-lading-lifecycle.md) |
| FEAT-05 | Cargo & DG manifest, manifest reports | `ManifestView.tsx`, `ManifestReportsView.tsx` | admin, ops (finalise); admin (reopen) | Implemented | [05](./05-customs-sea-manifest.md) |
| FEAT-06 | NAFEZA ACID (ACID register, loading gate, e-manifest, D/O) | `AcidView.tsx`, `utils/nafeza.ts` | admin, ops | Implemented (tracked workflow, no Nafeza API) | [06](./06-egyptian-nafeza-acid-tracking.md) |
| FEAT-07 | UCR tracking (Nafeza / WCO) | `UcrView.tsx`, `utils/ucr.ts` | not guarded (viewer can edit) | Implemented | [07](./07-ucr-tracking.md) |
| FEAT-08 | Operational references (job files) | `ReferenceViews.tsx` | not guarded (viewer can edit) | Implemented | [08](./08-operational-references.md) |
| FEAT-09 | Container storage & depot movements | `OperationsViews.tsx` (`StorageView`) | admin, ops | Implemented | [09](./09-container-storage-and-yard.md) |
| FEAT-10 | Amendment & cancellation fees | `FeesView.tsx`, `utils/fees.ts` | admin, ops, finance (finance approves) | Implemented | [10](./10-amendment-and-cancellation-fees.md) |
| FEAT-15 | Reference profitability report | `ReferenceViews.tsx`, `utils/refProfit.ts` | n/a | Implemented | [15](./15-reference-profitability-report.md) |

### Import
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-35 | Import operations: import files, D/O release, demurrage & detention, deposits, import rates, import prints | `ImportView.tsx`, `utils/imports.ts`, `utils/importLedger.ts`, `documents/ImportDocs.tsx` | admin, ops | Implemented | [35](./35-import-operations.md) |

### Accounting
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-14 | Chart of accounts, account ledger (debit / credit), journal entries, trial balance, period close | `AccountingView.tsx`, `LedgerPanels.tsx`, `AccountLedgerPanel.tsx`, `PeriodClosePanel.tsx`, `utils/ledger.ts`, `utils/periodLock.ts` | admin, finance | Implemented | [14](./14-accounting-and-reconciliation.md) |
| FEAT-31 | Treasury: daily debit / credit day book, cash & bank summary | `TreasuryViews.tsx`, `TreasuryDayBook.tsx`, `utils/treasury.ts` | admin, finance | Implemented | [31](./31-treasury-general-ledger-and-day-book.md) |
| FEAT-32 | Bank transactions (debit / credit register, cheques, bank accounts), bank statements, bank reconciliation | `BankingView.tsx`, `utils/banking.ts` | admin, finance | Implemented | [32](./32-banks-cheques-and-reconciliation.md) |
| FEAT-28 | Tax reports & financial statements | `FinancialReportsView.tsx`, `utils/statements.ts` | n/a | Implemented (ledger-driven) | [28](./28-taxes-and-financial-reports.md) |
| FEAT-30 | Employee custodies | `TreasuryViews.tsx` (`CustodyView`), `utils/custody.ts` | admin, finance | Implemented | [30](./30-employee-custodies.md) |
| FEAT-33 | Fixed assets & depreciation (tab of Chart of accounts) | `FixedAssetsPanel.tsx`, `utils/assets.ts` | admin, finance | Implemented | [33](./33-fixed-assets-and-depreciation.md) |
| FEAT-16 | Currencies & dated FX rates | `FinanceExtraViews.tsx` (`RatesView`) | admin, finance | Implemented | [16](./16-exchange-rates-and-fx-calculator.md) |
| FEAT-34 | Tax rates with effective dates | `TaxRatesView.tsx`, `utils/taxRates.ts` | admin, finance | Implemented | [34](./34-tax-rates.md) |
| FEAT-17 | Invoice layout customizer (invoice print designer) | `InvoiceDesignerView.tsx` | not guarded | Implemented | [17](./17-invoice-layout-customizer.md) |

### Customers & agents
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-18 | Clients & agents list | `EntityViews.tsx` (`ClientsView`) | admin, finance, ops | Implemented | [18](./18-clients-directory.md) |
| FEAT-11 | Customer & agent invoices | `InvoicesView.tsx`, `utils/receivables.ts` | admin, finance | Implemented | [11](./11-invoicing-and-receivables.md) |
| FEAT-29 | Receipts, debit & credit notes; Reports (balances, aging, statement of account) | `ReceivablesView.tsx`, `utils/receivables.ts` | admin, finance | Implemented | [29](./29-receipts-debit-and-credit-notes.md) |
| FEAT-12 | Client & agent statements (invoice-only screens) | — | n/a | **Removed** in the accounting restructure; use Reports › Statement of account | [12](./12-client-and-agent-statements.md) |

### Vendors
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-19 | Vendor list | `EntityViews.tsx` (`VendorsView`) | admin, finance, ops | Implemented | [19](./19-vendors-directory.md) |
| FEAT-27 | Vendor bills, pay bills, vendor reports | `BillsView.tsx`, `PayablesView.tsx`, `utils/payables.ts` | admin, finance | Implemented | [27](./27-vendor-bills-and-payables.md) |
| FEAT-13 | Direct costs register | `BillsView.tsx` (`costs` tab) | admin, finance | Implemented (not posted to the ledger); the stand-alone `CostsView` screen was removed | [13](./13-direct-costs-tracking.md) |

### Admin & HR
| ID | Feature | Main source | Write roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-20 | HR: employees, KPIs & commissions | `HrView.tsx`, `utils/hr.ts` | admin, hr (pay: admin, finance in Accounting › Employee commissions) | Implemented | [20](./20-hr-and-kpi-bonuses.md) |
| FEAT-21 | All categories (master data) & “+ Add new” | `MastersView.tsx`, `MasterForm.tsx`, `utils/masterData.ts` | all but viewer | Implemented | [21](./21-master-data-catalogs.md) |
| FEAT-22 | Company profile & branches | `AdminViews.tsx` | admin | Implemented | [22](./22-company-and-branches.md) |
| FEAT-23 | Users, roles, department access & audit log | `AdminViews.tsx`, `utils/roles.ts` | admin | Implemented | [23](./23-users-rbac-and-audit.md) |
| FEAT-24 | Appearance, themes, fonts, print layouts, dates | `AdminViews.tsx` (`AppearanceView`) | all | Implemented | [24](./24-appearance-and-theming.md) |
| FEAT-25 | Document printing, A4 finance documents, downloads | `PrintModal.tsx`, `components/documents/*`, `utils/saveFile.ts` | n/a | Implemented | [25](./25-maritime-document-printing.md) |

---

## Sidebar structure (`src/components/Sidebar.tsx`)
| Department | Group | Screens (view key) |
|---|---|---|
| — | — | Dashboard (`dashboard`) |
| Operations | — | Shipping instructions (`shipping_inst`), Bookings (`bookings`), Bills of lading (`bls`), Manifest (`manifest`), Manifest reports (`manifestreports`), NAFEZA ACID (`acid`), UCR tracking (`ucr`), References (`refs`), Container storage (`storage`), Amend & cancel fees (`fees`) |
| Import | — | Import files (`imp_files`), Delivery orders & release (`imp_do`), Demurrage & detention (`imp_dnd`), Import dashboard (`imp_reports`), Import rates (`imp_rates`) |
| Accounting | — | Chart of accounts (`accounting`), Treasury (debit / credit) (`treasury`), Bank transactions (`banktx`; tabs Cheques `cheques` and Bank accounts `banks`), Bank statements (`bankstmt`), Bank reconciliation (`bankrec`) |
| Accounting | More | Financial reports (`finreports`), Tax reports (`taxreports`), Employee custodies (`custody`), Employee commissions (`commissions`), Currencies & FX rates (`rates`), Tax rates (`taxrates`), Invoice layout (`invlayout`) |
| Customers & agents | — | Clients & agents (`clients`), Invoices (`invoices`), Receipts, debit & credit notes (`receipts`), Reports (`arreports`) |
| Vendors | — | Vendors (`vendors`), Bills & pay bills (`bills`), Reports (`apreports`) |
| Admin | — | HR, KPIs & commissions (`hr`), All categories (`masters`), Appearance (`appearance`), Company profile (`company`), Branches (`branches`), Users (`users`), Roles & permissions (`roles`), Audit log (`audit`), Report a problem (`problems`) |

Route `refreport` (reference profitability) is reached from References and the dashboard. `banks` and `cheques` still route (dashboard links, saved permissions) and open Bank transactions on that tab. Retired keys `stmt`, `agstmt` and `costs` are gone; a saved role holding them is read as `arreports` / `bills` (`upgradeRetiredPermissions` in `utils/roles.ts`).

## Cross-cutting observations
- **One ledger:** invoices and bills are posted by `syncInvoices` / `syncBills` on every save (`App.handleSaveDb`); receipts, notes, payments, custodies, treasury rows, cheques, bank transactions, commissions and depreciation post through `postEntry`. Corrections reverse; nothing posted is deleted.
- **Branch scope:** the header branch selector was removed, so `selectedBranch` is always `'all'` and screens show every active branch the user is assigned to. Branch-specific numbering (`BKG-ALY-…`) still follows the document's branch.
- **Dates:** shown and typed as dd/mm/yyyy, stored as ISO.
- **Language:** the UI and all print layouts are English only; data typed in Arabic is kept and printed as typed.
