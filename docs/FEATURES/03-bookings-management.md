# FEAT-03: Liner & Charter Bookings Management

## Feature Information
- **Feature Name:** Liner & Charter Bookings Management
- **Feature ID:** `FEAT-03`
- **Description:** Full lifecycle management for maritime bookings supporting Liner (FCL/LCL) and Charter (Voyage/Time) services, `.docx` Shipping Instruction / Shipping Declaration upload & auto-fill, pre-fill handoff from `ShippingInstructionView`, dual **Submit Booking** vs **Submit & Approve Booking** actions, credit-limit checks on approval, automatic downstream entity instantiation (Reference, UCR, Invoice, Draft B/L), cascading edits, post-submission SOLAS VGM data collection, and printable Booking Advice & VGM Certificates.
- **Business Purpose:** Serve as the primary commercial intake point that converts client shipping instructions into confirmed vessel allocations, customs references, B/L drafts, freight invoices, and verified container gross mass declarations.
- **Target User / Actor:** Operations (`ops`) and System Admin (`admin`) for write actions; all other roles read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Bookings** (`currentView === 'bookings'`), Dashboard -> **New Booking**, or **Shipping instructions** -> **Create Booking from Form** / **To Booking**.
- **Available Actions:**
  - **Upload SI / Declaration (`.docx`):** Click `Upload SI / Declaration (.docx)` to parse a Word document and auto-fill booking parties, route, cargo, equipment, DG, and cut-off fields.
  - **Download `.docx` Templates:** Download pre-filled or blank `SI .docx` or `Declaration .docx` templates directly from the Booking header.
  - **Submit Booking:** Save a new booking request (`status = 'requested'`) with auto-created Reference and UCR.
  - **Submit & Approve Booking:** Save and immediately approve the booking (`status = 'confirmed'`) in one action, generating its USD freight invoice and (for Liner) Draft Bill of Lading.
  - **Edit Non-Cancelled Booking:** Modify particulars and cascade updates to linked B/Ls and unpaid non-fee freight invoices.
  - **Approve Pending Booking (`Approve`):** Confirm a `requested` booking (with 2-click credit-limit override warning if exceeded).
  - **Cancel Requested Booking:** Marks `status = 'cancelled'` (`window.confirm` prompt).
  - **Client VGM Data Form (`VGM Form`):** Available on any non-cancelled booking (before or after approval) to collect Method 1 or Method 2 SOLAS container weights, seals, and signatory details, syncing weights/containers to linked B/Ls.
  - **Print Documents:** `Advice` (`BookingConfirmationDoc`) and `VGM Cert` (`VgmCertificateDoc`) via `PrintModal`.
  - **Fee Triggers:** `Amend fee` and `Cancel + fee` navigate to `FeesView`.
- **Input Fields:**
  - Core: `Service Type` (`liner` | `charter`), `Operating Branch`, `Client / Merchant (Customer) *` (with `<datalist id="bkg-customers-list">` from `db.m.customers`), `Consignee *`, `POL`, `POD`, `Vessel`, `Voyage No. *`.
  - Liner-specific: `Cargo Mode` (`fcl` | `lcl`), `Container Type` (`20GP`, `40GP`, `40HC`), `Quantity of Containers`, or `Volume (CBM)`.
  - Charter-specific: `Charter Type` (`voyage` | `time`), `Daily Rate (USD)`, `Days`.
  - Terms & Equipment: `Freight Payment Terms` (`prepaid` | `collect`), `Freight Payable At`, `Booking Agent`, `IMO / Haz Containers`, `IMO Class`, `Gate-in Terminal / Depot`, `Dry Cut-Off`, `VGM (SOLAS) Cut-Off`.
  - Extended Particulars Toggle (`+ Show Extended Cargo, Shipper, HS Code, Weight & Reference Particulars`): `Shipper Name`, `Notify Party`, `Requestor / Contact`, `Service Contract / EDI Ref`, `Cargo Description`, `Packages & HS Code`, `Gross / Net Weight (KG)`, `Origin / Final Destination`, `Customer Ref / PO No.`, `Reefer / SOC Count`, `SI Cut-Off`, `Booking Notes`.
- **Validation & Error States:**
  - Required: `customer` and `consignee` (shows browser `alert('Please fill in Client/Customer and Consignee.')` if blank).
  - `.docx` parse errors or unrecognized templates show an inline dismissible error banner (`siError`).
  - VGM modal validates every row has a non-empty `container_no` and `vgm_weight_kg > 0`.

## Technical Implementation
- **Source Files:** `src/views/BookingsView.tsx`, `src/utils/docxHelper.ts` (`parseShippingDocx`, `downloadShippingDocx`), `src/components/documents/AdditionalDocs.tsx` (`BookingConfirmationDoc`, `VgmCertificateDoc`), `src/services/db.ts`, `src/utils/calculations.ts`.
- **Key Functions:**
  - `applySiFieldsToForm` & `handleUploadSiDocx` (`BookingsView.tsx:160, 234`): Invokes `parseShippingDocx(file)`, maps port/vessel/IMDG strings with `matchListOption`, expands extended fields, stores `siMeta` (`Booking['si_doc']`), and displays `siBanner`. Also triggered via `useEffect` when `prefillSi` arrives from `ShippingInstructionView`.
  - `saveBooking(approveImmediately)` (`BookingsView.tsx:485`):
    - On **Edit**: Updates `db.bookings[idx]`, cascades party/route/cargo/packages/HS/weight fields to matching `db.bls`, and recalculates `amount` + `lines` on unpaid non-fee `db.invoices`. Logs `booking.edited`.
    - On **Create**: Generates `BKG-{BRANCH}-{YEAR}-{SEQ}` via `seq()`, creates `ReferenceItem` via `createNewReference()` if `refId` is empty, creates `UcrItem` via `createNewUcr()`, links any source `ShippingInstructionDoc` (`status = 'used'`), prepends to `db.bookings`, logs `booking.created`, and calls `executeApproveOnDb()` if `approveImmediately === true`.
  - `executeApproveOnDb(targetDb, bookingId)` (`BookingsView.tsx:390`):
    - Sets `bkg.status = 'confirmed'`.
    - Calculates freight via `calculateLinerFreight` (`20GP: $950`, `40GP: $1,600`, `40HC: $1,750`, `LCL: $85/CBM min 1`) or `calculateCharterFreight` (`dailyRate * days`).
    - Reads today's USD FX rate via `getRateOfForDate('USD', nowIso().slice(0, 10), targetDb.rates || [], targetDb.rate_history || [])` (fallback `'48.50'`) and auto-creates an `unpaid` USD `Invoice`.
    - If `service === 'liner'`, auto-creates a `draft` `BillOfLading` carrying shipper, consignee, notify party, route, cargo summary, packages, HS code, weights, and DG flags.
  - `handleConfirmBooking` (`BookingsView.tsx:713`): Checks unpaid invoices against `credit_limit` of `customer` or `agent` with 2-click override, then calls `executeApproveOnDb`.
  - `openVgmModal` & `handleSaveVgm` (`BookingsView.tsx:764, 842`): Pre-populates container rows from `booking.qty`, default tare weights (`20GP: 2200`, `40GP: 3700`, `40HC: 3900`), and cargo weight; auto-calculates `vgm_weight_kg` under Method 2; saves `Booking.vgm`, syncs `container_no`, `seal_no`, `tare_weight`, and `gross_weight` to linked B/Ls, and logs `booking.vgm_submitted`.

## Feature Dependencies
- Depends on `PORTS_LIST`, `VESSELS_LIST`, `IMDG_CLASSES`, `seq`, `createNewReference`, `createNewUcr`, `logAudit` (`src/services/db.ts`).
- Depends on `calculateLinerFreight`, `calculateCharterFreight`, `toMinor`, `getRateOfForDate` (`src/utils/calculations.ts`).
- Depends on `parseShippingDocx`, `downloadShippingDocx` (`src/utils/docxHelper.ts`).
- Shares `PrintModal` via `App.handlePrintBooking` and `App.handlePrintVgm`.

## Developer Notes
- **Agent Credit Check Caveat:** `handleConfirmBooking` (`BookingsView.tsx:721-723`) checks `agentRecord ? i.agent_id === agentRecord.id : i.customer === targetEntity.name && i.status === 'unpaid'`; because `&&` binds tighter than `?:`, agent checks include paid invoices as well as unpaid ones.
- **`onNavigateToFee` Context:** Clicking `Amend fee` or `Cancel + fee` switches `currentView` to `'fees'`, but `App.tsx` does not pass the booking ID into `FeesView`.
