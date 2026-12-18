# FEAT-06: NAFEZA ACID (Egypt Advance Cargo Information)

## Feature Information
- **Feature Name:** NAFEZA ACID
- **Feature ID:** `FEAT-06`
- **Description:** Carrier-side compliance for Egypt's Nafeza single window and the ACI / ACID regime: ACID register with format checks, Nafeza verification log, loading gate, CargoX document checklist, per-voyage e-manifest filing tracker with the 48h-before-berthing deadline, D/O and customs release cycle, manifest amendments, exemptions and agency onboarding.
- **Integration:** None. ShipERP is not connected to the Nafeza or CargoX APIs. Every status is a tracked workflow: staff record what Nafeza / CargoX show (including VerifyACIDs request and response ids). The UI says so.
- **Target User / Actor:** `ops` and `admin` write; other roles read.

## Rules applied (src/utils/nafeza.ts)
| Rule | Value | Source |
| --- | --- | --- |
| ACID | 19 digits, unsegmented | ECA ACI Shipping Lines Guide v1.5 |
| Importer tax no. | 9 digits (EG prefix tolerated) | same |
| Exporter ID | ISO country + type 01 (registry) / 02 (VAT) + number, XML `ExporterNumber` = `CC-TT-NNN` | same |
| E-manifest | on Nafeza ≥ 48h before berthing; CUSCAR D95B, ECA XML or direct entry | same |
| ACID validity | 3 months if unused | same |
| Loading | no loading with missing / invalid ACID | ECA guide, carrier advisories (Maersk, ONE) |
| Exemptions | personal effects, diplomatic, MoD, MoI, other sovereign bodies | forwarder advisories |

The old 72h "deep-sea" lead time was removed: `calculateAcidDeadline` now uses 48h for every voyage.

## Sections of the tab
1. **Services & alerts** – KPIs, compliance alerts (missing ACID, blocked loads, manifest due/overdue, rejected manifests, expiring ACIDs, open amendments), services analysis table, deadlines and consequences, agency readiness checklist (`db.nafeza.setup`).
2. **ACID register** – create/edit (exemption + reference, exporter ID type), search/filter, per-record ACI checklist, CargoX docs (`missing → uploaded → shared`), verification log (`AcidRecord.checks`), history, print details sheet. Create **and** edit sync ACID / tax / exporter onto the B/L.
3. **Loading gate** – every B/L with an `EG*` POD: Clear / Blocked / ACID missing / Exempt with reasons. Sidebar badge = unloaded Egypt-bound B/Ls failing the gate.
4. **E-manifest filing** – one card per Egypt-bound vessel/voyage, respecting the manifest selection `db.voy[k].bl_ids`; ETA from `db.voy[k].date_arr/time_arr`, else booking `eta_pod`. Filing state in `db.voy[k].nafeza` (`status`, `method`, `ref`, `hist`). Submitted / accepted roll onto each B/L's ACID record.
5. **D/O & release** – arrival notice, charges, OBL, D/O, customs release, gate-out (`AcidRecord.release`). D/O is blocked by unpaid invoices, un-surrendered original B/L or a manifest line not accepted.
6. **Amendments** – requests per B/L (`AcidRecord.amendments`), warning for consignee / ACI / destination changes after loading.

## Out of scope
Air-cargo ACI (from 1 Jan 2026, airlines), the importer's ACI request and the broker's customs declaration (other parties), live Nafeza / CargoX APIs (need ECA credentials and e-Tokens).

## Tests
`npx tsx --test src/utils/nafeza.test.ts`

## Readiness and D/O (December 2026, PR 45)

- The agency **Nafeza readiness** checklist is saved for the whole company (`db.nafeza.setup`), with who ticked each item and when (`setup_by`).
- **Delivery order:** enter the free days (`do_free_days`); the D/O is valid to the end of the free time and shows *valid until* or *expired*, with the count of containers gated out. **Print D/O** prints the delivery order (vessel / voyage, port of discharge, consignee, containers, validity, signature). Issuing a D/O needs the **Issue D/O** permission (`acid.issue_do`, FEAT-23).
