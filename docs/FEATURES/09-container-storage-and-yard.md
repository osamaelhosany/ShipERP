# FEAT-09: Container Storage & Depot Movements

## Feature Information
- **Feature Name:** Container Storage & Depot Movements
- **Feature ID:** `FEAT-09`
- **Description:** Container movement log (gate-in, gate-out, discharge, load, transfer, repair, survey) with add / edit / delete, validation, EIR condition, a billing lock and a full audit trail.
- **Business Purpose:** Keep the custody timeline of each container across yards, depots and vessels, the basis for storage charges and equipment control.
- **Target User / Actor:** `ops` and `admin` write; `viewer` read-only.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:** Sidebar → **Operations** → **Container storage** (`currentView === 'storage'`); Operations dashboard *Export containers by stage* card.
- **Form:** container no., type (container types master), event, location (must come from the **Storage locations** category), move date, seal, EIR condition (normal / damaged / needs repair) and remarks.
- **Rules:**
  - ISO 6346 check digit on the container number.
  - No future dates; gate-out not before the container's gate-in.
  - **Edit** loads a move into the form; container no., event and date stay locked once the container's storage charges appear on an invoice or vendor bill.
  - **Delete** uses a two-step confirm and is blocked when the storage charges are billed.
- **History:** searchable, newest first.

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`StorageView`), `src/utils/containerMoves.ts`, `src/utils/iso6346.ts`.
- **Audit:** `storage.move.added`, `storage.move.updated` (with field diff), `storage.move.deleted`.
- **Data Model:** `ContainerMove` in `src/types/erp.ts`; stored in `db.cmoves`. Older moves that stored a location id still display the location name.
- **Tests:** `src/utils/containerMoves.test.ts`.

## Developer Notes
- `ContainerAuditRecord` (`db.audits`) is still defined but has no screen (physical yard audit).
- **Domain gaps:** no storage or demurrage & detention (D&D) charge calculation from free days (the Storage locations category already has *free storage days*), no per-diem for leased equipment, and no EDI gate messages (CODECO / COARRI) from terminals.
