# Documentation Changelog

## 2026-12-18 — Accounting restructure

Accounting split into three sidebar departments, in Osama's order:
- **Accounting:** Chart of accounts (new *Account ledger (debit / credit)* tab, moved from Treasury), Treasury (debit / credit) (day book + cash & bank summary), Bank transactions (new debit / credit register by bank and period; Cheques and Bank accounts as tabs), Bank statements, Bank reconciliation. A *More* group keeps financial and tax reports, custodies, commissions, FX and tax rates, invoice layout.
- **Customers & agents:** Clients & agents, Invoices, Receipts / debit & credit notes, Reports.
- **Vendors:** Vendors, Bills & pay bills, Reports.

Removed as weak or duplicated: Client statements and Agent statements (`StatementsView`, invoice-only; Reports › Statement of account replaces them), the Treasury *Cash receipt & payment vouchers* tab (the day book posts the same movements), the unreachable `CostsView` screen (Bills keeps its Direct costs tab), the dead `InvLayoutView`, and the five-tab bar repeated on every bank screen. Saved roles with `stmt` / `agstmt` / `costs` keys are read as `arreports` / `bills` (`upgradeRetiredPermissions`).

Docs: FEAT README (catalogue and sidebar map), FEAT-12, 13, 14, 31, 32, project structure. Tests: new `rolesRetired.test.ts`.

## 2026-12-18 — Main dashboard split into Export, Import, Financial, Admin

- **FEAT-02:** tabs are now Export, Import, Financial and Admin, in that order. The Operations tab became Export; NAFEZA ACID and e-manifest alerts moved to Import; employee custodies moved from HR to Financial; Financial shows how far the books are closed; the new Admin tab has System administration (users, roles, branches, problem reports, audit activity) and HR & personnel. `hr` users get the Admin tab with HR only.
- **FEAT-23 / UI guide / API reference:** dashboard names and functions.
- Tests: `dashboard.test.ts` and `roles.test.ts` cover the admin figures, period-close months, Nafeza alerts and custom-role tabs.

## 2026-12-18 — Receipt and payment voucher layouts; letterheads on every print

- FEAT-29: receipt voucher in three layouts (A classic, B modern, C two copies per page) with settled-before and balance-after per invoice. FEAT-11: receipt icon on invoices that have a receipt; print banner after Receive payment.
- FEAT-27: new payment voucher for bill payments in the same three layouts; Print in the payments list and after Pay bills.
- FEAT-24: Receipt voucher and Payment voucher in Document Print Layouts. Document headers now cover every print: VGM declaration, receipt and payment vouchers, debit / credit notes, cheque vouchers, vendor bill, statements of account, reports and ledgers (tax invoices keep the invoice designer).
- Tests: new `vouchers.test.ts`.

## 2026-12-17 — Docs for PRs 43, 44 and 45

These PRs changed code only. Documented now:
- **FEAT-23:** Roles & permissions (roles as data, screen × View/Create/Edit/Delete matrix, Special actions with Issue D/O), Report a problem tickets and the admin register, audit actions shown as words. Feature catalogue and sidebar map.
- **FEAT-03 / FEAT-04 / WF-05:** Cancel asks a reason, is blocked by an issued B/L, cancels open B/Ls (new `cancelled` B/L status), lists unpaid invoices. **FEAT-10:** cancellation fee once per booking and only on a cancelled booking, reason and amount checks.
- **FEAT-11 / FEAT-28:** Taxable default, zero-rated / exempt VAT codes, Needs credit note, zero-rated and exempt sales in the VAT return.
- **FEAT-06 / WF-03:** readiness saved with who ticked it; D/O free days, validity, gate-out count, Print D/O, Issue D/O permission. **FEAT-07:** UCR document scans. **FEAT-26:** SI container search.
- **FEAT-27 / 31 / 32 / 33:** available balance on payout forms, Allow overdraft. **FEAT-29 / 30:** void reasons. **FEAT-20:** salary checks, *Not started yet*.
- **FEAT-24 / UI guide:** sortable tables, input layout; 49 screens. Data models.

## 2026-12-15 — Docs for PR 38 (Import operations department)

PR 38 changed code only. Documented now:
- **New FEAT-35 Import operations** and **WF-12 Import file from pre-alert to close**: ten stages, D/O release checks, local charges and collect freight invoice, demurrage & detention tiers and free days, container deposits posting to new account `2410` (`ID` journal) with set-off on refund, alerts, eight import prints in four designs, demo files, edit / delete / sort.
- Features catalogue and sidebar map (Import department), user-flow index, docs README.
- FEAT-02: Import operations dashboard tab (admin, ops, viewer). FEAT-14: account `2410`, posting rule and `ID` prefix. FEAT-21: Import department group with Import rates; sortable columns. FEAT-24: Import department documents panel and Import documents letterhead. FEAT-25: every print in Arial; import documents.
- UI guide: 47 screens; layout audit at 1366 / 1920 / 390 px. Data models (`imports`), project structure.
- Tests: 149 tests in 30 files (new `imports.test.ts`).

## 2026-12-11 — Docs for PR 36 (print designer, letterheads, Excel export)

PR 36 changed code only. Documented now: FEAT-17 (Invoice layout is the A4 invoice designer; company print profile; five designs), FEAT-24 (Invoice designs and Document headers in Appearance), FEAT-25 (letterheads on booking, B/L, manifest and SI / declaration prints), FEAT-11 (Excel export of one invoice or the filtered list).

## 2026-12-05 — Docs review after PRs 33 and 34

- Test counts brought to 29 files / 147 tests in the overview, README, onboarding, configuration, structure and assessment.
- UI guide: 42 screens with Accounting › Employee commissions; finance approves and invoices fees; viewers can't see commissions; HR row no longer says only admin pays.
- `window.alert`/`confirm` count corrected to 30 in onboarding, API reference and UI guide.
- The container condition rename (Sound → Normal) is documented in its own open PR.

## 2026-12-05 — Accounting and release fixes from the docs review

Code and docs changed together. Resolves CRIT-03, CRIT-04, HIGH-08, HIGH-09, HIGH-10 and HIGH-11 in [PROJECT-ASSESSMENT.md](./PROJECT-ASSESSMENT.md).

- **Financial statements from the ledger (FEAT-28):** new `utils/statements.ts`. The income statement lists revenue, cost of sales, operating expenses and other income per account from postings; the balance sheet groups every asset, liability and equity account and closes earnings into equity, with a *Balanced* / difference banner. The overhead % is no longer deducted in the statements. Notes show what is outside the ledger (direct costs, legacy documents).
- **VAT return from the VAT accounts (FEAT-28):** output and input VAT come from postings to 2210 and 1510, so debit and credit notes, custody expense receipts, manual journals and reversals are included; split by document type, with registers that show the taxable base and journal.
- **B/L release check (FEAT-04, WF-02):** new `utils/release.ts`. Release is held until every invoice on the booking, every fee invoice on the B/L and every debit note on those invoices is paid, and is held when nothing is invoiced. Admin can override with a reason (stored on the B/L, audited). The hold reasons show in the row instead of an alert.
- **Finance access (FEAT-10, FEAT-20, FEAT-23, WF-05, WF-10):** finance opens Amend & cancel fees to approve and invoice fees, and has Accounting › **Employee commissions** to pay and undo payments. HR still accrues and approves. Viewers cannot see commissions.
- **Period lock (FEAT-14, WF-11):** Accounting › Chart of accounts › **Period close**. Postings, reversals and invoice / bill changes dated in a closed period are refused. Finance or admin closes; only admin reopens, with a reason.
- **Demo users (FEAT-01, FEAT-23, WF-01, configuration and deployment guides):** demo department users and sign-in hints only in a demo build (`VITE_DEMO=true`); the first admin must change the password in a normal build; password reset and new users get a random one-time password.
- **Tests:** 147 tests in 29 files (new: `statements`, `release`, `periodLock`, `demo`).

## 2026-12-05 — Docs brought up to date with the current code

**New feature docs:** FEAT-29 Receipts, debit & credit notes · FEAT-30 Employee custodies · FEAT-31 Treasury general ledger & day book · FEAT-32 Banks, cheques & reconciliation · FEAT-33 Fixed assets & depreciation · FEAT-34 Tax rates.

**New user flows:** WF-08 Custody from advance to settlement · WF-09 Daily treasury day book · WF-10 HR KPI and commission cycle · WF-11 Month-end close.

**Rewritten:** feature catalogue (by department, with write roles and sidebar map), dashboards, bookings, B/L (7-section form, container lines), references, storage, invoices, general ledger (system accounts, posting rules, journal numbering), reference profit, HR, All categories, payables, tax and financial reports, SI/VGM; user flows 02–07; architecture, data models, project structure, testing guide, overview, API reference (domain modules), integrations (`pdf-lib`, sandboxed downloads), UI guide (41-screen inventory, chart colours, print layouts), assessment and roadmap.

**Corrected:** install with `bun install` (plain `npm install` fails on an esbuild peer conflict); run all 25 test files with `npx tsx --test src/utils/*.test.ts`; demo users per department; no branch or theme selector in the header; font is restored on reload; `.docx` upload moved to Shipping instructions; clipboard is no longer used; `shiperp.dashtab` key added.

**New findings recorded** in [PROJECT-ASSESSMENT.md](./PROJECT-ASSESSMENT.md): statements not ledger-driven, VAT report misses notes and custody VAT, single-invoice release gate, approvals routed to a department that can't open the screen, no period lock, demo users seeded everywhere, plus a shipping-industry gap list (ETA e-invoicing, WHT, Nafeza file, D&D, EDI, FX revaluation, payroll, eBL).
