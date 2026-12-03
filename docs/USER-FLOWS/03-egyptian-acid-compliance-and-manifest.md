# WF-03: Egyptian Nafeza ACID Compliance & Customs Manifest Filing

## 1. Business Purpose
Ensure all cargo bound for Egyptian discharge ports (`EGALY`, `EGDAM`, `EGPSD`) complies with Egyptian Customs Nafeza ACI regulations by capturing a valid 19-digit ACID before vessel arrival and embedding ACID/tax details onto Bills of Lading and Customs Sea Manifests.

## 2. Starting Point
Bill of Lading exists for an Egyptian port of discharge (`pod` matching `/^EG/`), monitored in **ACID tracking** (`AcidView.tsx`).

## 3. Flow Diagram

```mermaid
flowchart TD
    A[BL created with POD = EG*] --> B{AcidRecord linked?}
    B -- No --> C[AcidView displays Amber Missing ACID Warning]
    C --> D[Ops registers 19-digit ACID + Importer Tax + Exporter VAT/CC + ETA + Voyage Type]
    D --> E{19 numeric digits & unique?}
    E -- No --> F[Alert error; block save]
    E -- Yes --> G[Save AcidRecord & sync acid_no/tax/VAT onto linked BL]
    G --> H[calculateAcidDeadline computes 48h short-sea or 72h deep-sea countdown]
    H --> I[Ops progresses status: requested -> issued -> verified -> on_bl -> manifest_submitted -> accepted -> cleared]
    I -- Issue found --> J[Click 'Correction Needed' -> status='correction']
    J --> I
    I --> K[BL reaches 'issued'/'released' -> ManifestView auto-groups by Vessel/Voyage]
    K --> L[Edit Voyage metadata -> Print Sea/DG Manifest or Copy Manifest JSON]
```

## 4. Step-by-Step Execution
1. **Detection (`AcidView.tsx:58`):** `missingEgyptBls` scans `db.bls` for `pod` starting with `EG` lacking a matching `AcidRecord`.
2. **Registration (`AcidView:handleSubmit`):** Validates `/^\d{19}$/` and uniqueness, stores `AcidRecord` with initial `hist` entry, and copies `acid_no`, `importer_tax`, `exporter_vat`, `exporter_cc` onto the linked `BillOfLading`.
3. **Deadline Monitoring (`calculateAcidDeadline`):**
   - Deep-sea (`vtype === 'other'`): deadline = `ETA - 72 hours`.
   - Short-sea (`vtype === 'short'`): deadline = `ETA - 48 hours`.
   - Displays `Manifest overdue by ...` (red), `Manifest due in ...` `< 24h` (amber), or `>= 24h` (emerald). Alert clears once status is `manifest_submitted`, `accepted`, or `cleared`.
4. **Status & Verification Actions:**
   - **Verified on Nafeza Today:** Stamps `verified_on` and upgrades `requested`/`issued` to `verified`.
   - **Advance to Next Step:** Steps through `requested -> issued -> verified -> on_bl -> manifest_submitted -> accepted -> cleared`.
   - **Correction Needed:** Sets status to `correction` and appends to `hist`.
5. **Manifest Generation (`ManifestView.tsx`):** Once the B/L is `issued` or `released`, `ManifestView` groups it by `Vessel / Voyage No.` and exports printable Sea Cargo Manifest, IMDG Dangerous Goods Manifest, or clipboard JSON (`acid_no` included).

## 5. Integrations & Limitations
- **External Nafeza Portal:** `AcidView` provides a direct link to `https://www.nafeza.gov.eg/en`; there is no automated API sync with Nafeza.
- **Details Sheet:** Clicking **Print Details Sheet** currently triggers a toast message rather than opening `PrintModal`.
