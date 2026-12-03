# Features Catalog

This directory documents every feature implemented in ShipERP, grouped by functional area. Each document details business purpose, user experience, technical implementation, dependencies, and developer guidance.

---

## Feature Inventory & Status Matrix

| ID | Feature | View / Component | Allowed Roles | Status | Doc |
|---|---|---|---|---|---|
| FEAT-01 | Authentication, First-Login Reset & Session | `LoginScreen.tsx`, `App.tsx` | All | Implemented (client-only session) | [01-authentication-and-session.md](./01-authentication-and-session.md) |
| FEAT-02 | Operations Control Center Dashboard | `DashboardView.tsx` | All | Implemented | [02-dashboard-control-center.md](./02-dashboard-control-center.md) |
| FEAT-03 | Liner & Charter Bookings Management | `BookingsView.tsx` | View: All; Write: `admin`, `ops` | Implemented (includes `.docx` SI upload, Submit/Approve, SOLAS VGM modal) | [03-bookings-management.md](./03-bookings-management.md) |
| FEAT-04 | Bills of Lading & Cargo Release Gate | `BlsView.tsx` | View: All; Write: `admin`, `ops` | Implemented | [04-bills-of-lading-lifecycle.md](./04-bills-of-lading-lifecycle.md) |
| FEAT-05 | Customs Sea Cargo & DG Manifest | `ManifestView.tsx` | All | Implemented | [05-customs-sea-manifest.md](./05-customs-sea-manifest.md) |
| FEAT-06 | Egyptian Nafeza ACID Tracking | `AcidView.tsx` | View: All; Write: `admin`, `ops` | Partially Implemented (Print Details Sheet is toast stub) | [06-egyptian-nafeza-acid-tracking.md](./06-egyptian-nafeza-acid-tracking.md) |
| FEAT-07 | Unique Consignment Reference (UCR) | `OperationsViews.tsx` (`UcrView`) | All | Implemented | [07-ucr-tracking.md](./07-ucr-tracking.md) |
| FEAT-08 | Operational Shipment References | `OperationsViews.tsx` (`ReferencesView`) | All | Implemented | [08-operational-references.md](./08-operational-references.md) |
| FEAT-09 | Container Storage & Depot Movements | `OperationsViews.tsx` (`StorageView`) | All | Partially Implemented (yard inventory audit entity unused) | [09-container-storage-and-yard.md](./09-container-storage-and-yard.md) |
| FEAT-10 | Amendment & Cancellation Fees | `OperationsViews.tsx` (`FeesView`) | All | Partially Implemented (logs fee; does not auto-bill invoice or read nav target) | [10-amendment-and-cancellation-fees.md](./10-amendment-and-cancellation-fees.md) |
| FEAT-11 | Tax Invoicing & Payment Settlement | `InvoicesView.tsx` | View: All; Write: `admin`, `finance` | Implemented (date-aware FX lookup via `invDate`) | [11-invoicing-and-receivables.md](./11-invoicing-and-receivables.md) |
| FEAT-12 | Client & Agent Statements of Account | `StatementsView.tsx`, `EntityViews.tsx`, `StatementDoc.tsx` | All | Partially Implemented (standalone `StatementsView` date filter does not filter invoice rows; `ClientsView` has integrated report filters) | [12-client-and-agent-statements.md](./12-client-and-agent-statements.md) |
| FEAT-13 | Direct Operational Costs Tracking | `BillsView.tsx` (`costs` tab), `FinanceExtraViews.tsx` (`CostsView`) | View: All; Write (`BillsView`): `admin`, `finance` | Implemented | [13-direct-costs-tracking.md](./13-direct-costs-tracking.md) |
| FEAT-14 | Chart of Accounts, Journal & Reconciliation | `AccountingView.tsx` | View: All; Write: `admin`, `finance` | Implemented (Aging sums mixed currencies as `$`) | [14-accounting-and-reconciliation.md](./14-accounting-and-reconciliation.md) |
| FEAT-15 | Reference Profitability Report (EGP) | `FinancialReportsView.tsx` (`refs` tab), `OperationsViews.tsx` (`RefReportView`) | All | Implemented | [15-reference-profitability-report.md](./15-reference-profitability-report.md) |
| FEAT-16 | Currencies List & Date-by-Date FX Rates | `FinanceExtraViews.tsx` (`RatesView`) | View: All; Write: `admin`, `finance` | Implemented | [16-exchange-rates-and-fx-calculator.md](./16-exchange-rates-and-fx-calculator.md) |
| FEAT-17 | Invoice Layout Customizer | `FinanceExtraViews.tsx` (`InvLayoutView`) | All | Implemented (subset of `InvoiceLayoutTpl` fields editable) | [17-invoice-layout-customizer.md](./17-invoice-layout-customizer.md) |
| FEAT-18 | Clients & Shipping Agents Management & Reports | `EntityViews.tsx` (`ClientsView`) | View: All; Write: `admin`, `finance`, `ops` | Implemented | [18-clients-directory.md](./18-clients-directory.md) |
| FEAT-19 | Maritime Vendors Management & Reports | `EntityViews.tsx` (`VendorsView`) | View: All; Write: `admin`, `finance`, `ops` | Implemented | [19-vendors-directory.md](./19-vendors-directory.md) |
| FEAT-20 | HR Roster, Doc Expiry & KPI Bonuses | `EntityViews.tsx` (`HrView`) | `admin`, `hr` | Prototype / Partially Implemented (KPI bonus uses hardcoded `38, 40` numbers) | [20-hr-and-kpi-bonuses.md](./20-hr-and-kpi-bonuses.md) |
| FEAT-21 | Master Data Catalogs | `EntityViews.tsx` (`MastersView`) | All | Implemented (read-only static lists) | [21-master-data-catalogs.md](./21-master-data-catalogs.md) |
| FEAT-22 | Company Profile & Branch Management | `AdminViews.tsx` (`CompanyView`, `BranchesView`) | `admin` | Implemented | [22-company-and-branches.md](./22-company-and-branches.md) |
| FEAT-23 | Users, RBAC & Immutable Audit Trail | `AdminViews.tsx` (`UsersView`, `AuditView`) | `admin` | Implemented | [23-users-rbac-and-audit.md](./23-users-rbac-and-audit.md) |
| FEAT-24 | Appearance, Themes & Typography | `AdminViews.tsx` (`AppearanceView`), `Header.tsx` | All | Implemented (`Ocean Light` & `Harbor Dark`) | [24-appearance-and-theming.md](./24-appearance-and-theming.md) |
| FEAT-25 | Maritime & Financial Document Printing + PDF | `PrintModal.tsx`, `components/documents/*`, `App.tsx` | All | Implemented | [25-maritime-document-printing.md](./25-maritime-document-printing.md) |
| FEAT-26 | Pre-Booking Shipping Instructions (.docx) & Client VGM | `ShippingInstructionView.tsx`, `BookingsView.tsx`, `docxHelper.ts` | View: All; Write: `admin`, `ops` | Implemented | [26-shipping-instructions-and-vgm.md](./26-shipping-instructions-and-vgm.md) |
| FEAT-27 | Vendor Bills, Accounts Payable & Payment Vouchers | `BillsView.tsx` | View: All; Write: `admin`, `finance` | Implemented | [27-vendor-bills-and-payables.md](./27-vendor-bills-and-payables.md) |
| FEAT-28 | Taxes Reports & Financial Statements | `FinancialReportsView.tsx` (`TaxesReportView`, `FinancialReportsView`) | All | Implemented | [28-taxes-and-financial-reports.md](./28-taxes-and-financial-reports.md) |

---

## Cross-Cutting Observations
- **Accounting Department Navigation:** In `Sidebar.tsx`, the Accounting section is organized into 8 primary workflows (`1. Vendors`, `2. Clients & agents`, `3. Chart of accounts`, `4. Create & list invoices`, `5. Create & list bills`, `6. Currencies & FX rates`, `7. Taxes reports`, `8. Financial reports`) plus `Invoice layout`. Legacy routes (`stmt`, `agstmt`, `costs`, `refreport`) remain active in `App.tsx` for programmatic navigation (such as `ReferencesView` linking to `refreport`).
- **Write Enforcement:** `ShippingInstructionView`, `BookingsView`, `BlsView`, `AcidView`, `InvoicesView`, `BillsView`, `AccountingView`, `RatesView`, `ClientsView`, and `VendorsView` enforce `canWrite` checks in UI rendering. Older views (`OperationsViews`, `CostsView`, `InvLayoutView`, `HrView`) still render mutation forms regardless of `viewer` role.
- **Branch Scoping:** `BookingsView`, `BlsView`, `InvoicesView`, `BillsView`, `DashboardView`, `ReferencesView`, `RefReportView`, `UcrView`, `AccountingView`, `TaxesReportView`, `FinancialReportsView`, and `CostsView` filter records by `selectedBranch`; `AcidView`, `ManifestView`, `StorageView`, `FeesView`, `StatementsView`, `ShippingInstructionView`, `ClientsView`, `VendorsView`, and `HrView` operate globally or only attach `selectedBranch` on record creation.
