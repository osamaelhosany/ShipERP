# User Flows & Business Workflows

This directory documents the primary end-to-end user journeys and operational business workflows implemented in ShipERP.

## Workflow Index

| ID | Workflow Name | Starting Point | Primary Actors | File |
|---|---|---|---|---|
| WF-01 | Workstation Authentication & First-Login Password Rotation | `LoginScreen` | All Users, Admin | [01-authentication-and-first-login.md](./01-authentication-and-first-login.md) |
| WF-02 | End-to-End Liner Booking to Payment-Gated Cargo Release | `ShippingInstructionView` / `BookingsView` | `ops`, `finance`, `admin` | [02-liner-booking-to-cargo-release.md](./02-liner-booking-to-cargo-release.md) |
| WF-03 | Egyptian Nafeza ACID Compliance & Customs Manifest Filing | `AcidView` -> `ManifestView` | `ops`, `admin` | [03-egyptian-acid-compliance-and-manifest.md](./03-egyptian-acid-compliance-and-manifest.md) |
| WF-04 | Tax Invoicing, Payment Settlement & Bank Reconciliation | `InvoicesView` -> `AccountingView` | `finance`, `admin` | [04-invoicing-payment-and-bank-reconciliation.md](./04-invoicing-payment-and-bank-reconciliation.md) |
| WF-05 | Booking Editing Cascade, Amendment Fee & Cancellation | `BookingsView` -> `FeesView` | `ops`, `admin` | [05-booking-amendment-and-cancellation.md](./05-booking-amendment-and-cancellation.md) |
| WF-06 | Pre-Booking Shipping Instruction (.docx) to Booking & Client VGM | `ShippingInstructionView` -> `BookingsView` | `ops`, `admin` | [06-shipping-instruction-docx-to-vgm.md](./06-shipping-instruction-docx-to-vgm.md) |
| WF-07 | Vendor Bills, Payment Vouchers, Taxes & Financial Statements | `BillsView` -> `FinancialReportsView` | `finance`, `admin` | [07-vendor-bill-tax-and-financial-reporting.md](./07-vendor-bill-tax-and-financial-reporting.md) |
