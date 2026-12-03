# FEAT-21: Master Data Catalogs

## Feature Information
- **Feature Name:** Master Data Catalogs (All Categories)
- **Feature ID:** `FEAT-21`
- **Description:** Read-only three-tab reference catalog displaying Port UN/LOCODEs, Commercial Fleet Vessels, and IMO IMDG Dangerous Goods classes.
- **Business Purpose:** Give operators quick visibility into standardized ports, fleet vessels, and IMDG hazard classifications used across Bookings, B/Ls, and Manifests.
- **Target User / Actor:** All authenticated users.
- **Implementation Status:** Implemented (read-only static constants; does not manage `db.m.ports`, `db.m.vessels`, `db.m.containers`, `db.m.tariffs`, `db.m.agents`, `db.m.service_items`, `db.m.storage_locations`, or `db.m.dg_goods` dynamically).

## User Experience
- **Accessibility:** Sidebar -> **Admin** -> **All categories** (`currentView === 'masters'`).
- **Tabs:**
  1. **Ports & Terminals:** `UN/LOCODE` (`EGALY`, `EGDAM`, `EGPSD`, `ITGOA`, `DEHAM`, `CNSHA`, `AEJEA`) and `Port Name`.
  2. **Fleet Vessels:** `MV Nile Star`, `MV Delta Trader`, `MV Pharos` with `EG - Egypt` flag badge.
  3. **IMDG Dangerous Goods Classes:** All 20 IMDG classes (`1.1` through `9`).

## Technical Implementation
- **Source Files:** `src/views/EntityViews.tsx` (`MastersView`, lines 485–590), `src/services/db.ts` (`PORTS_LIST`, `VESSELS_LIST`, `IMDG_CLASSES`).

## Feature Dependencies
- Imports static arrays from `src/services/db.ts`.

## Developer Notes
- **Extending to Dynamic Masters:** `db.m` in `ShipERPDatabase` already seeds rich master arrays (`ports`, `vessels`, `containers`, `tariffs`, `agents`, `service_items`, `storage_locations`, `dg_goods`), none of which currently have CRUD UIs in `MastersView`. Replacing the static imports with CRUD tabs over `db.m.*` will make all master tables user-editable.
