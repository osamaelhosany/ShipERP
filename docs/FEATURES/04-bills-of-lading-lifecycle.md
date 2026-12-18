# FEAT-04: Bills of Lading — Form, Lifecycle & Cargo Release

## Feature Information
- **Feature Name:** Bills of Lading & Cargo Release
- **Feature ID:** `FEAT-04`
- **Description:** Sectioned B/L form with multi-line party blocks, full routing, cargo and dangerous-goods particulars, container lines with ISO 6346 checks and automatic totals, Egyptian Nafeza ACID data, and issue / clause details; followed by the `draft → approved → issued → released` lifecycle with a release check on every invoice of the shipment, non-negotiable copies and selectable print layouts.
- **Business Purpose:** Produce a B/L whose particulars match the booking, the shipping instruction and the container / VGM list, get the client's approval of the draft, issue the right release type (original, telex release, sea waybill), and stop cargo release while any charge on the shipment is unpaid.
- **Target User / Actor:** `ops` and `admin` write; `finance` cannot open the screen; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Operations** → **Bills of lading** (`currentView === 'bls'`). A draft B/L is created automatically when a liner booking is confirmed (FEAT-03).
- **Form (`BlForm`), seven numbered sections:**
  1. **Booking and B/L details:** link to a booking with **Pull from booking** (parties, routing, cargo), from the linked **SI**, and **Reload containers** from the booking's Containers & VGM list; branch; B/L category `master` / `house` (house requires the master B/L no.); release type (original, telex release, sea waybill); number of originals; freight terms and payable at; service / movement (e.g. FCL/FCL); export references and forwarding agent reference.
  2. **Parties:** shipper, consignee (with a **TO ORDER** shortcut for a negotiable B/L), notify, also notify, delivery agent. Each is a multi-line upper-case block (name, address, city / country, tax ID / contact) that can be filled from Customers or Agents.
  3. **Routing and vessel:** pre-carriage by, place of receipt, POL, point and country of origin, ocean vessel, voyage, POD, onward inland routing, place of delivery, final destination.
  4. **Cargo:** marks and numbers, resizable description of goods, HS code, declared value (ad valorem); dangerous goods (UN no., proper shipping name, IMDG class, packing group, flash point, marine pollutant).
  5. **Containers:** one line per container (`BlContainerLine`): number, type, seal(s), packages and kind, gross, net, CBM, tare and VGM. Checks: ISO 6346 check digit, duplicate numbers, net above gross. Totals feed gross / net / CBM / packages automatically.
  6. **Customs: Egypt (Nafeza ACID):** ACID (19 digits), importer tax number and foreign exporter ID, mandatory when the POD is in Egypt.
  7. **Issue, on board and clauses:** place and date of issue, shipped-on-board date, clauses / remarks (e.g. `FREIGHT PREPAID`, `CLEAN ON BOARD`).
- **Validation:** shipper, consignee, description and voyage required; net ≤ gross; valid ACID and importer tax format; master B/L no. for a house B/L; UN no. and IMDG class when DG = yes; container line errors. Warnings (not blocking): Egyptian POD without ACID or importer tax, exporter ID format, FCL without container numbers.
- **Lifecycle (`BlsView`):**
  1. **Draft / Proforma:** choose *Draft* or *Proforma* and click **Client confirmed** → `approved`. The confirming party is taken from the booking customer (else shipper, else consignee).
  2. **Issue B/L:** pick Original, Telex release or Sea waybill → `issued` (originals default to 3 for an original, 0 otherwise; issue date set if empty). Issued B/Ls can be picked for the voyage manifest (FEAT-05).
  3. **Release cargo:** the release button appears only when the release check passes; otherwise the row shows *Hold: charges unpaid* or *Hold: not invoiced* with the reasons (each open invoice or debit note and its open amount). The check covers **every** invoice on the booking (freight, local charges, D&D, fee invoices), fee invoices linked to the B/L, and debit notes raised against those invoices, using the open balance after receipts and credit notes (`invoiceOpen`, `debitNoteOpen`). A shipment with **no invoice** is held: prepaid freight has not been billed, or freight collect and local charges have not been billed to the consignee. An admin can **Override and release…** with a reason (credit terms, bank guarantee, letter of indemnity); the reason, user, time and the blockers at that moment are stored on the B/L (`release_override`) and in the audit log (`bl.released_override`), and the row shows *Released by override*.
- **Freight paid? column:** *paid* when everything is settled, *N open* when items are open, *No invoice* when nothing is billed; the tooltip lists the invoice numbers.
- **Other actions:** print (layout A / B / C chosen in Admin › Appearance), **Copy (N)** non-negotiable copy with counter, reprint copy, **Amend fee** (opens FEAT-10 pre-filled with this B/L), edit, two-click delete.

## Technical Implementation
- **Source Files:** `src/components/BlForm.tsx`, `src/views/BlsView.tsx`, `src/utils/blLines.ts`, `src/utils/iso6346.ts`, `src/utils/nafeza.ts` (ACID / tax ID checks), `src/components/documents/PrintLayoutDocs.tsx`, `src/components/documents/printLayouts.ts`, `src/utils/printData.ts`.
- **Key Functions:**
  - `blLines.ts`: `blLinesOf`, `emptyBlLine`, `linesFromBooking`, `validateBlLines`, `blTotals`, `legacyFromLines` (keeps the old single `container_no` / `seal_no` / weights in sync), `migrateBlLines` (single-container B/Ls become one line on load), `partyBlock`, `originalsText`, `splitPackages`.
  - `BlsView.tsx`: `handleFormSubmit` (number `BL-{BRANCH}-{YYYY}-{SEQ}`), `handleClientConfirm`, `handleIssueBl`, `handleReleaseCargo` (with optional override reason), `handleIssueCopy`, `handleDeleteBl`.
  - `utils/release.ts`: `blInvoices` (invoices on the booking or linked to the B/L through a fee), `releaseCheck` (`ok`, `blockers`, `open` items), `canOverrideRelease` (admin). Tests: `release.test.ts`.
- **Audit:** `bl.created`, `bl.edited`, `bl.client_confirmed`, `bl.issued`, `bl.released`, `bl.released_override`, `bl.copy_issued`, `bl.deleted`.
- **Printing:** the layouts read the B/L's container lines first (VGM / tare from the booking), keep line breaks in the description, and print clauses, delivery agent and final destination. Print layouts are English only; data typed in Arabic prints as entered.

## Feature Dependencies
- FEAT-03 (booking, Containers & VGM), FEAT-26 (SI), FEAT-06 (ACID), FEAT-05 (manifest), FEAT-10 (fees), FEAT-21 (customers, agents, ports, vessels, container types, DG list).

## Developer Notes
- The release check does not yet look at demurrage & detention that has accrued but is not invoiced (no D&D engine, see the assessment), and does not record surrender of the full set of originals.
- Finance users cannot open this screen, so the override is admin-only.
- **Domain gaps:** no electronic B/L (DCSA eBL / platform) export, no B/L amendment history after issue (amendments are charged in FEAT-10 but the changed fields are not versioned), and no delivery order (D/O) document from this screen (D/O tracking lives in NAFEZA ACID, FEAT-06).

## Cancelled status (December 2026, PR 45)

New B/L status `cancelled`: set on draft / approved B/Ls when their booking is cancelled. The row shows *Cancelled with its booking* and has no edit or workflow actions.
