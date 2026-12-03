# FEAT-09: Container Storage & Depot Movements

## Feature Information
- **Feature Name:** Container Storage & Depot Movements
- **Feature ID:** `FEAT-09`
- **Description:** Equipment movement event log tracking container gate-in, gate-out, vessel loading/discharging, inter-terminal transfers, and workshop repairs along with customs seal numbers.
- **Business Purpose:** Maintain an equipment custody timeline across container yards, depots, and vessels.
- **Target User / Actor:** Operations (`ops`), Yard/Depot staff, System Admin (`admin`).
- **Implementation Status:** Partially Implemented (`ContainerMove` logging works; `ContainerAuditRecord` / `db.audits` physical yard audit and `db.m.storage_locations` dropdown are defined in types/seed but not wired into UI).

## User Experience
- **Accessibility:** Sidebar -> **Operations** -> **Container storage** (`currentView === 'storage'`), or Dashboard -> **Container Yard Status**.
- **Available Actions:**
  - Log a container movement event (`gate_in`, `gate_out`, `load_vessel`, `discharge_vessel`, `transfer`, `repair`).
  - View reverse-chronological Depot Movement History table.
- **Input Fields & Validation:**
  - `Container Prefix & Number` (`required`, auto-uppercased).
  - `Container Type` (`20GP`, `40GP`, `40HC`, `20RF`, `40RF`).
  - `Movement Event`, `Yard Location / Terminal` (`required`), `Customs Seal No.`.

## Technical Implementation
- **Source Files:** `src/views/OperationsViews.tsx` (`StorageView`, lines 430–585), `src/services/db.ts`.
- **Key Functions:**
  - `handleRecordMove` (`OperationsViews.tsx:445`): Creates `ContainerMove` with `date` (today `YYYY-MM-DD`), `by: user.email`, prepends to `db.cmoves`, logs `storage.move`, and saves DB.
- **Data Model:** `ContainerMove` (`src/types/erp.ts:275`). Note `db.audits` (`ContainerAuditRecord[]`) and `db.m.storage_locations` exist in `ShipERPDatabase` / `createInitialDatabase`.

## Feature Dependencies
- Seeded with 1 `gate_in` record for `MEDU7829104` in `db.ts:650`.

## Developer Notes
- **Orphaned Fields / Seed Data:**
  - `StorageView` sets `loc` to a free-text input defaulting to `'Damietta Yard Zone B-04'`, while the seeded move in `db.ts:656` stores `storageLocations[0].id` (a UUID). Replacing `loc` with a `<select>` backed by `db.m.storage_locations` (or resolving IDs to names) would unify this.
  - `cond` (`sound` | `damaged` | `needs repair`), `note` (state exists on line 442 but no input rendered), `survey` event, and `ContainerAuditRecord` (`db.audits`) are not yet exposed in the UI.
  - `selectedBranch` is passed to `StorageView` but not stored on `ContainerMove` or used to filter `cmoves`.
