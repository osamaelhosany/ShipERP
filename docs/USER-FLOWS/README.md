# User Flows & Business Workflows

End-to-end journeys implemented in ShipERP, with Mermaid diagrams. *Last reviewed: 15 December 2026.*

## Workflow Index

| ID | Workflow | Starting point | Actors | File |
|---|---|---|---|---|
| WF-01 | Sign-in, first-login password change and department landing | Login screen | All | [01](./01-authentication-and-first-login.md) |
| WF-02 | Liner booking to payment-gated cargo release | Bookings | `ops`, `finance`, `admin` | [02](./02-liner-booking-to-cargo-release.md) |
| WF-03 | Egyptian Nafeza ACID compliance and manifest filing | NAFEZA ACID → Manifest | `ops`, `admin` | [03](./03-egyptian-acid-compliance-and-manifest.md) |
| WF-04 | Invoicing, collection (receipts and cheques) and bank reconciliation | Invoices → Receipts → Bank reconciliation | `finance`, `admin` | [04](./04-invoicing-payment-and-bank-reconciliation.md) |
| WF-05 | Booking amendment, amendment fee and cancellation | Bookings → Amend & cancel fees | `ops`, `admin` | [05](./05-booking-amendment-and-cancellation.md) |
| WF-06 | Shipping instruction (PDF / .docx) to booking and SOLAS VGM | Shipping instructions → Containers & VGM | `ops`, `admin` | [06](./06-shipping-instruction-docx-to-vgm.md) |
| WF-07 | Vendor bills, payments, VAT and financial statements | Bills & payments → Reports | `finance`, `admin` | [07](./07-vendor-bill-tax-and-financial-reporting.md) |
| WF-08 | Employee custody: cash advance to settlement | Employee custodies | `finance`, `admin` | [08](./08-employee-custody-advance-to-settlement.md) |
| WF-09 | Daily cash register in the treasury day book | Treasury general ledger | `finance`, `admin` | [09](./09-daily-treasury-day-book.md) |
| WF-10 | KPI scorecards and commission accrual to payment | HR, KPIs & commissions | `hr`, `admin` | [10](./10-hr-kpi-and-commission-cycle.md) |
| WF-11 | Month-end close checklist | Accounting | `finance`, `admin` | [11](./11-month-end-close.md) |
| WF-12 | Import file from pre-alert to D/O, D&D, deposit refund and close | Import files → Delivery orders → Demurrage & detention | `ops`, `admin`, `finance` | [12](./12-import-file-pre-alert-to-close.md) |
