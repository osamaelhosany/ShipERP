# WF-03: Egyptian Nafeza ACID Compliance, Loading Gate and Manifest Filing

## 1. Business Purpose
For cargo discharged in Egypt, make sure every B/L carries a valid 19-digit ACID (or a recorded exemption), importer tax number and foreign exporter ID before loading; file the e-manifest on Nafeza at least 48 hours before berthing; and control D/O and customs release at destination. ShipERP tracks these steps; the filings themselves happen on Nafeza / CargoX.

## 2. Starting Point
An `ops` or `admin` user. A B/L exists with a POD whose UN/LOCODE starts with `EG`.

## 3. Flow

```mermaid
flowchart TD
    A[B/L with EG* POD] --> B{ACID on B/L or in ACID register?}
    B -- No --> C[Services & alerts: Missing ACID; Loading gate: ACID missing]
    C --> D[ACID register: create record, 19 digits, importer tax 9 digits, exporter ID CC-TT-NNN, or exemption]
    D --> E[Verification log: record Nafeza VerifyACIDs request / response ids; CargoX docs missing -> uploaded -> shared]
    B -- Yes --> F[Loading gate]
    E --> F
    F --> G{Clear / Exempt?}
    G -- Blocked --> H[Fix the reasons shown, no loading]
    G -- Clear --> I[B/L issued, ticked on the voyage manifest, Mark as done]
    I --> J[E-manifest filing card per voyage: deadline = ETA - 48h]
    J --> K[Record filing: method CUSCAR / XML / direct entry, reference, status]
    K --> L{Accepted?}
    L -- Rejected --> M[Amend and refile; alert stays open]
    L -- Accepted --> N[Arrival: D/O & release]
    N --> O{Invoices paid, OBL surrendered, manifest line accepted?}
    O -- No --> P[D/O blocked]
    O -- Yes --> Q[D/O issued, customs release, gate-out]
```

## 4. Detailed Steps & System Responses
1. **Detection:** the Services & alerts tab and the Operations dashboard *Nafeza alerts* tile count missing ACIDs, blocked loads, manifests due / overdue, rejected manifests, expiring ACIDs (validity 3 months if unused) and open amendments. The sidebar badge shows unloaded Egypt-bound B/Ls failing the gate.
2. **ACID register:** create / edit syncs ACI fields to the B/L; a details sheet prints.
3. **B/L form:** section 6 (Nafeza ACID) validates the same formats and warns when they are missing for an Egyptian POD (FEAT-04).
4. **Manifest:** only the B/Ls ticked on the voyage manifest (`db.voy[k].bl_ids`) are on the e-manifest card.
5. **Amendments:** requests per B/L; changes of consignee, ACI data or destination after loading are warned.

## 5. Integrations
- None live. Nafeza, ECA and CargoX are not called; staff record what those portals show. A link to the Nafeza portal is provided.

## 6. Error & Recovery Scenarios
- **Invalid ACID / tax ID / exporter ID:** format error with the rule from `src/utils/nafeza.ts`.
- **Manifest overdue:** alert remains until a filing is recorded; penalties apply outside the system.

## Update (December 2026, PR 45)

Readiness ticks are saved with who ticked them. A D/O carries free days and a validity date, can be printed, and needs the Issue D/O permission.
