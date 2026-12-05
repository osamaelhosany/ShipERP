# FEAT-04: Bills of Lading — Form, Lifecycle & Cargo Release

## Feature Information
- **Feature Name:** Bills of Lading & Cargo Release
- **Feature ID:** `FEAT-04`
- **Description:** Sectioned B/L form with multi-line party blocks, full routing, cargo and dangerous-goods particulars, container lines with ISO 6346 checks and automatic totals, Egyptian Nafeza ACID data, and issue / clause details; followed by the `draft → approved → issued → released` lifecycle with a freight-payment gate, non-negotiable copies and selectable print layouts.
- **Business Purpose:** Produce a B/L whose particulars match the booking, the shipping instruction and the container / VGM list, get the client's approval of the draft, issue the right release type (original, telex release, sea waybill), and stop cargo release while freight is unpaid.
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
  3. **Release cargo:** blocked with *Hold: Freight unpaid* while the booking's invoice is unpaid; otherwise → `released`.
- **Other actions:** print (layout A / B / C chosen in Admin › Appearance), **Copy (N)** non-negotiable copy with counter, reprint copy, **Amend fee** (opens FEAT-10 pre-filled with this B/L), edit, two-click delete.

## Technical Implementation
- **Source Files:** `src/components/BlForm.tsx`, `src/views/BlsView.tsx`, `src/utils/blLines.ts`, `src/utils/iso6346.ts`, `src/utils/nafeza.ts` (ACID / tax ID checks), `src/components/documents/PrintLayoutDocs.tsx`, `src/components/documents/printLayouts.ts`, `src/utils/printData.ts`.
- **Key Functions:**
  - `blLines.ts`: `blLinesOf`, `emptyBlLine`, `linesFromBooking`, `validateBlLines`, `blTotals`, `legacyFromLines` (keeps the old single `container_no` / `seal_no` / weights in sync), `migrateBlLines` (single-container B/Ls become one line on load), `partyBlock`, `originalsText`, `splitPackages`.
  - `BlsView.tsx`: `handleFormSubmit` (number `BL-{BRANCH}-{YYYY}-{SEQ}`), `handleClientConfirm`, `handleIssueBl`, `handleReleaseCargo`, `handleIssueCopy`, `handleDeleteBl`.
- **Audit:** `bl.created`, `bl.edited`, `bl.client_confirmed`, `bl.issued`, `bl.released`, `bl.copy_issued`, `bl.deleted`.
- **Printing:** the layouts read the B/L's container lines first (VGM / tare from the booking), keep line breaks in the description, and print clauses, delivery agent and final destination. Print layouts are English only; data typed in Arabic prints as entered.

## Feature Dependencies
- FEAT-03 (booking, Containers & VGM), FEAT-26 (SI), FEAT-06 (ACID), FEAT-05 (manifest), FEAT-10 (fees), FEAT-21 (customers, agents, ports, vessels, container types, DG list).

## Developer Notes
- **Release gate scope:** `handleReleaseCargo` checks only the *first* invoice with the same `booking_id`, ignores debit notes and local charges, and passes when no invoice exists (manual B/Ls). A stricter gate would use the open balance of all of the booking's receivables (`invoiceOpen`) and, for originals, record surrender of the full set.
- Release uses `window.alert` for the hold message.
- **Domain gaps:** no electronic B/L (DCSA eBL / platform) export, no B/L amendment history after issue (amendments are charged in FEAT-10 but the changed fields are not versioned), and no delivery order (D/O) document from this screen (D/O tracking lives in NAFEZA ACID, FEAT-06).
