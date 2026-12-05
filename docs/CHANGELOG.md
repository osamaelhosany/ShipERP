# Documentation Changelog

## 2026-12-05 — Docs brought up to date with the current code

**New feature docs:** FEAT-29 Receipts, debit & credit notes · FEAT-30 Employee custodies · FEAT-31 Treasury general ledger & day book · FEAT-32 Banks, cheques & reconciliation · FEAT-33 Fixed assets & depreciation · FEAT-34 Tax rates.

**New user flows:** WF-08 Custody from advance to settlement · WF-09 Daily treasury day book · WF-10 HR KPI and commission cycle · WF-11 Month-end close.

**Rewritten:** feature catalogue (by department, with write roles and sidebar map), dashboards, bookings, B/L (7-section form, container lines), references, storage, invoices, general ledger (system accounts, posting rules, journal numbering), reference profit, HR, All categories, payables, tax and financial reports, SI/VGM; user flows 02–07; architecture, data models, project structure, testing guide, overview, API reference (domain modules), integrations (`pdf-lib`, sandboxed downloads), UI guide (41-screen inventory, chart colours, print layouts), assessment and roadmap.

**Corrected:** install with `bun install` (plain `npm install` fails on an esbuild peer conflict); run all 25 test files with `npx tsx --test src/utils/*.test.ts`; demo users per department; no branch or theme selector in the header; font is restored on reload; `.docx` upload moved to Shipping instructions; clipboard is no longer used; `shiperp.dashtab` key added.

**New findings recorded** in [PROJECT-ASSESSMENT.md](./PROJECT-ASSESSMENT.md): statements not ledger-driven, VAT report misses notes and custody VAT, single-invoice release gate, approvals routed to a department that can't open the screen, no period lock, demo users seeded everywhere, plus a shipping-industry gap list (ETA e-invoicing, WHT, Nafeza file, D&D, EDI, FX revaluation, payroll, eBL).
