# FEAT-35: Import Operations (Inbound Cycle, D/O, Demurrage & Detention)

## Feature Information
- **Feature Name:** Import Operations
- **Feature ID:** `FEAT-35`
- **Description:** A separate **Import** department that runs a liner agency's inbound cycle in Egypt, from the load-port pre-alert to the empty container's return and the file's close: Nafeza import manifest and ACID check, arrival notice, discharge, local charges invoice, delivery order (D/O) release checks, customs clearance, gate-out, empty return, demurrage & detention (D&D) with a tiered tariff, and refundable container deposits.
- **Business Purpose:** Export work (bookings, B/Ls) covers only half of an agency's business. Inbound boxes earn local charges and D&D, and the D/O must not be released before charges are paid, the original B/L is surrendered (or telexed) and a container guarantee is held.
- **Target User / Actor:** `admin` and `ops` write; `viewer` read-only (`readOnly = user.role === 'viewer'`). The screens are in `OPS_VIEWS`, so `finance` and `hr` don't see them.
- **Implementation Status:** Implemented (browser-only data, demo files seeded on load; no Nafeza or terminal interface).

## User Experience
- **Accessibility:** Sidebar → **Import** (its own department, between Operations and Accounting):

| Sidebar label | ViewKey | What it shows |
|---|---|---|
| Import files | `imp_files` | File list (search, stage filter, sortable columns), **New import file (pre-alert)**, Edit / Delete per row, and the file panel |
| Delivery orders & release | `imp_do` | Files at or near D/O release, the D/O checklist, D/O number and validity, gate pass |
| Demurrage & detention | `imp_dnd` | One line per container and clock (demurrage, detention) with days, free days, chargeable days, amount, last free day; D&D invoice |
| Import dashboard | `imp_reports` | KPIs, pipeline by stage, alerts, arrivals and TEU by port |
| Import rates | `imp_rates` | The Import rates master list (same list as All categories › Import department) |

- **File panel:** stage tracker with the ten stages, parties (shipper, consignee with 9-digit tax ID, notify, broker, load-port agent), voyage (vessel, voyage, POL, Egyptian POD, terminal, ETA / ATA), cargo (commodity, HS code, IMDG class), ACID (19 digits) or exempt, release type, freight term, containers (ISO 6346 number, type, seal, packages, weight and the discharge / gate-out / empty-return dates and return depot / damage), holds (customs, line, port, quarantine), deposit, and the file history.
- **Buttons work inline:** no `window.alert` / `confirm`. Blocked steps stay clickable and list what is missing; deletes and refunds need a second click to confirm. **Record receipt** opens the receipt form in place.
- **Delete:** a file with a posted invoice can't be deleted until that invoice is deleted or credited.

### Stages (`IMPORT_STAGES`, `src/utils/imports.ts`)
| # | Stage | To move here (`stageBlockers`) |
|---|---|---|
| 1 | Pre-alert | (created) |
| 2 | Manifest filed | Nafeza manifest reference; ACID of 19 digits or exempt; consignee tax ID of 9 digits |
| 3 | Arrival notice | ETA |
| 4 | Discharged | ATA, and a discharge date on every container |
| 5 | Charges invoiced | Local charges invoice issued |
| 6 | D/O released | Every D/O check passes (below) |
| 7 | Customs cleared | Customs declaration number; no customs hold |
| 8 | Gate-out full | Gate-out date on every container; none after the D/O expiry |
| 9 | Empty returned | Empty-return date on every container |
| 10 | Closed | D&D invoiced (when any is due) and paid; deposit refunded or set off |

### D/O release checks (`doChecks`)
Cargo discharged · valid ACID (or exempt) · import manifest filed · charges invoiced · local charges and collect freight paid · B/L released (original: 3/3 surrendered; telex: telex date recorded; sea waybill: none needed) · deposit received · no line hold.

### Charges and D&D
- **Local charges invoice:** from the Import rates, per container type (20' / 40' dry, 20' / 40' reefer) or per B/L. Defaults: D-THC, D/O fee, ISPS, cleaning, documentation & manifest fee, equipment imbalance. Collect freight is added when the freight term is collect. VAT 14% on taxable lines.
- **Demurrage** runs from discharge to gate-out (or today while in port), **detention** from gate-out to empty return (or today), both days counted. Free days default to 7 (demurrage) and 10 (detention), editable per file. After free time, tiers of 7 days, 7 days, then open-ended, each with its own rate per day by container size.
- **Deposit:** per container (default USD 1,000 / 1,500 / 3,000 / 4,000 for 20' / 40' / 20' reefer / 40' reefer); **Deposit received today** shortcut.

### Accounting (`src/utils/importLedger.ts`)
| Event | Journal |
|---|---|
| Local charges / D&D invoice | Normal invoice posting (SJ); paid by receipts (RV) |
| Deposit received | Dr bank or cash / Cr `2410` Container deposits held - import (`ID` journal, consignee as party) |
| Deposit refund | Open D&D and charges invoices are set off first by a receipt from `2410` (RV); the rest is paid back Dr `2410` / Cr bank or cash (`ID`) |

On load, `linkImportsToLedger` posts the demo files' invoices and deposits into the ledger once.

### Alerts (`importAlerts`, import dashboard and main dashboard)
Manifest not filed with ETA within 48 h; ACID missing before D/O; discharged without an arrival notice; D&D running with chargeable days, or free time ending within 2 days; D/O expired with boxes still in port; holds.

### Prints (`src/components/documents/ImportDocs.tsx`)
Job sheet, arrival notice (with estimated charges), deposit receipt, delivery order (terminal, customs and consignee copies), gate pass (one page per container), EIR with condition survey (one page per container), D&D statement with the tier calculation, deposit refund voucher. Each prints on one A4 sheet in Arial. Four designs (Classic, Modern, Minimal, Compact), chosen in **Print documents** or Admin › Appearance and saved for the whole company (`db.print_layouts.import`). The letterhead is the **Import documents** entry in Appearance › Document headers. Local charges and D&D invoices print with the company invoice design (FEAT-17).

## Technical Implementation
- **Source Files:** `src/views/ImportView.tsx`, `src/utils/imports.ts`, `src/utils/importLedger.ts`, `src/components/documents/ImportDocs.tsx`, `src/utils/masterData.ts` (`import_rates`), `src/views/DashboardView.tsx` (Import operations tab).
- **Storage:** `db.imports` (`ImportFile[]`), rates in `db.m.import_rates`. File numbers `IMP-<branch>-<year>-<seq>`.
- **Rates:** `ensureImportRates` seeds the built-in tariff into the master once; `applyImportRates` loads the master into the tariff on every load and save, so invoices, the arrival notice estimate, D&D and deposits all read the edited rates.
- **Demo data:** `ensureImports` seeds twelve files covering every stage, dated relative to today so D&D clocks and alerts stay live; container numbers pass ISO 6346.
- **Tests:** `src/utils/imports.test.ts` (tier split, demurrage dates, ISO 6346 demo numbers, D/O blocked until paid and surrendered, collect freight billed).

## Feature Dependencies
FEAT-11 invoices and FEAT-29 receipts, FEAT-14 ledger, FEAT-21 All categories, FEAT-24 appearance, FEAT-25 printing, FEAT-02 dashboards.

## Developer Notes / Gaps
- Import files are not linked to export bookings, B/Ls, the ACID register (FEAT-06) or container storage moves (FEAT-09); ACID and container data are typed on the file.
- Deposit and charges are handled in USD; the deposit uses the dated USD rate (fallback 48.5).
- No branch filter on the import screens beyond the file's branch number.
