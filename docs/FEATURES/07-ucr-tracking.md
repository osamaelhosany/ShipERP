# FEAT-07: Unique Consignment Reference (UCR) Tracking

## Feature Information
- **Feature ID:** `FEAT-07`
- **Description:** Consignment register keyed by the WCO Unique Consignment Reference. Each record links booking, customs declaration, B/L, NAFEZA ACID, containers, shipping instruction and invoices, and tracks the consignment from UCR issue to delivery.
- **Implementation Status:** Implemented (v2).

## Domain rules
- **WCO UCR:** one reference per consignment, issued as early as possible, unique nationally and internationally, max 35 characters: year digit + ISO 3166 country + trader ID + optional trader reference (e.g. `6GB123456789000-INV7781`). A builder is provided in the tab.
- **Egypt export (from 18 Jul 2026):** every sea export booking needs the 19-digit UCR the exporter obtains on Nafeza and the exporter's 9-digit tax ID. Carriers validate against Nafeza at booking, refuse split bookings and do not accept UCR / shipper changes after submission (cancel and rebook). The export declaration filed at customs carries the UCR.
- **Egypt import:** the consignment key is the 19-digit ACID, held in the NAFEZA ACID tab and shown here as a link (not copied).

## Data model (`UcrItem`)
`no` stays the internal file number (`UCR-{BRANCH}-{YEAR}-{SEQ}`). New optional fields: `scheme` (`eg_nafeza | wco | acid | internal`), `customs_ucr`, `direction`, `booking_id`, `exporter_tax`, `importer_tax`, `origin_country`, `dest_country`, `customs_broker`, `decl_type`, `decl_no`, `decl_date`, `customs_office`, `decl_cleared_on`, `stage`, `events[]`, `docs[]`, `updated_at`. `closed` is kept in step with `stage` for older code.

Booking, B/L, ACID, invoice, SI and container data are **not** duplicated: `ucrLinks()` in `src/utils/ucr.ts` resolves them live.

## UI (`src/views/UcrView.tsx`)
- KPI tiles: open consignments, Nafeza export UCRs, customs UCR missing/invalid, exports without declaration, records with blocking issues.
- Search across UCR, booking, B/L, ACID, declaration, container, invoice and party; filters by stage, direction, scheme, blocking issues; CSV register export.
- Detail panel: customs reference with validation, parties, declaration, supporting documents (SI references shown read-only), linked records with "Set UCR on B/L" and "Link booking", lifecycle stepper with a stage suggested from linked records, event log, close / reopen / cancel.
- Booking form captures the customs UCR and exporter tax ID (validated for Egyptian POL) and stores them on the UCR record; SI `ucr_no` / `shipper_tax_id` prefill them.
- Printed B/L and invoice show the customs UCR when recorded, else the file number (the invoice previously printed the internal id).

## Compliance checks (`ucrIssues`)
Invalid/missing UCR for its scheme; Egyptian export without Nafeza scheme or valid exporter tax ID; split booking; cargo at port without export declaration; shipper mismatch with booking; SI carrying another UCR; Egyptian import without ACID; B/L without UCR or pointing to another UCR.

## Tests
`npx tsx --test src/utils/ucr.test.ts`

## Document scans (December 2026, PR 45)

Each document on a UCR file can carry an attached scan (PDF or image, up to 2 MB), kept with the record (`docs[].file`) and opened or downloaded from the row.
