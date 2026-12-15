# WF-12: Import File from Pre-alert to Close

*Actors: `ops` / `admin` (Import department), `finance` for receipts. Screens: Import › Import files, Delivery orders & release, Demurrage & detention.* Details in [FEAT-35](../FEATURES/35-import-operations.md).

```mermaid
flowchart TD
  A[Pre-alert from load-port agent<br/>New import file] --> B[Manifest filed on Nafeza<br/>ACID 19 digits or exempt, consignee tax ID]
  B --> C[Arrival notice to consignee<br/>ETA + estimated charges]
  C --> D[Discharged<br/>ATA + discharge date per box; demurrage clock starts]
  D --> E[Local charges invoice SJ<br/>+ collect freight]
  E --> F{D/O checks}
  F -- paid RV, B/L 3/3 or telex or waybill,<br/>deposit received ID, no line hold --> G[D/O released<br/>terminal / customs / consignee copies]
  F -- missing --> E
  G --> H[Customs cleared<br/>declaration no., no customs hold]
  H --> I[Gate-out full<br/>gate pass, EIR; demurrage stops, detention starts]
  I --> J[Empty returned<br/>EIR survey, damage]
  J --> K[D&D invoice if due, paid]
  K --> L[Deposit refund<br/>set off open invoices from 2410, pay back rest]
  L --> M[Closed]
```

1. **Pre-alert:** create the file with B/L number, release type, freight term, parties, voyage and containers.
2. **Manifest filed:** enter the Nafeza manifest reference at least 48 h before berthing; the dashboard alerts when it is late.
3. **Arrival notice:** print it for the consignee and notify party.
4. **Discharged:** record the ATA and each container's discharge date.
5. **Charges invoiced:** issue the local charges invoice from the Import rates; finance (or the desk with **Record receipt**) records payment.
6. **D/O released:** record 3/3 originals or the telex date, take the deposit (posts `ID`), then release with D/O number and validity.
7. **Cleared / gate-out / empty returned:** dates per container drive the demurrage and detention clocks.
8. **Close:** invoice D&D when due, get it paid or set off against the deposit, refund the rest, then close.
