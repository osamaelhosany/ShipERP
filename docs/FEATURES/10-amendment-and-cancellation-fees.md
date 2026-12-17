# FEAT-10: Amendment & Cancellation Fees

## Feature Information
- **Feature Name:** Amendment & Cancellation Fees
- **Feature ID:** `FEAT-10`
- **Description:** Fee register for amendment, correction, switch B/L, telex release, change of destination, late SI / VGM and booking cancellation charges. Fees are priced from the tariff, approved when discounted / waived / above a limit, and billed on an `Invoice` with `fee_type`.
- **Target User / Actor:** Operations (`ops`) and Finance (`finance`) record fees; Finance and Admin approve; Admin maintains fee defaults.
- **Implementation Status:** Implemented.

## User Experience
- **Access:** Sidebar -> Operations -> **Amend & cancel fees** (open to `ops`, `finance` and `admin`), or the `Amend fee` / `Cancel + fee` buttons on Bookings, B/Ls and Manifest. The buttons open a new fee prefilled with the booking, B/L or voyage that was clicked.
- **Sections:**
  - **Overview:** KPIs (all, pending approval, to invoice, invoiced unpaid, paid, waived; totals per currency), totals by fee type and a "needs attention" list.
  - **Fee register:** add / edit / delete form and a filterable table (search, type, status, timing) with expandable details and per-fee history.
  - **Fee tariff:** default amount per fee type, currency, VAT and approval limit (admin only), plus the lane tariff lines found in Masters > Tariffs and charges.

## Data captured per fee (`FeeLogItem`)
| Group | Fields |
|---|---|
| Identity | `no` (FEE-<branch>-<year>-<seq>), `type` (FeeKind), `branch_id` |
| Documents | `booking_id`, `bl_id`, `voyage_key`, `ref_id`, `target` (display no.), `customer` (bill-to) |
| Amendment | `field`, `old_value`, `new_value`, `requested_by`, `requested_on`, `reason`, `timing` (before cut-off / after cut-off / after manifest / after sailing, computed automatically, can be overridden) |
| Charge | `tariff_amount`, `tariff_source`, `qty`, `fee` (unit), `override_reason`, `currency`, `taxable`, `tax_rate`, `subtotal`, `tax`, `total` |
| Control | `approval`, `approved_by`, `approved_at`, `waived`, `waive_reason`, `invoice` / `invoice_id`, `acid_amend_id`, `notes`, `hist[]`, `updated_at/by` |

Legacy rows (`type` = booking / bl / manifest / cancel) are read through `normalizeKind()`.

## Business rules
- **Tariff:** a line in Masters > Tariffs and charges whose `charge` equals the fee type's charge name (e.g. "Switch B/L fee"), matching POL / POD (blank = any) and valid on the request date, wins. Otherwise `db.fees.rates[kind]`, then the legacy `db.fees` fields, then a built-in default. The Fee tariff section can add the charge names to Service items so lane tariffs can be created.
- **Override:** any amount or currency different from the tariff requires an override reason.
- **Approval:** a discount below tariff, a waiver, or a total above `db.fees.approval_limit` sets `approval = 'pending'`; Finance / Admin approve or reject (not their own fee unless Admin). Fees within tariff are approved automatically.
- **Invoicing:** "Invoice" on an approved fee creates an unpaid `Invoice` (`fee_type` amendment / cancellation, one line, VAT as on the fee) and links it. An invoiced fee cannot be deleted, and its type, documents and amounts are locked until the invoice is credited.
- **Delete:** two-step confirm; logged in the audit trail with type, amount and reason.
- **Cancellation:** a booking cancellation fee can also cancel the booking. Cancelling is refused while a B/L for the booking is issued / released. Unpaid freight invoices are no longer deleted; the user is told to credit them in Invoices.
- **Nafeza:** for Egypt-bound B/Ls with an ACID record, the fee can file a new manifest / ACI amendment in the Nafeza ACID amendments log or link an existing one (`fee_id` on the amendment), so the amendment is recorded once.
- **Audit:** `fees.created`, `fees.edited` (field-level diff), `fees.deleted`, `fees.approved`, `fees.rejected`, `fees.invoiced`, `fees.tariff_updated`, `booking.cancelled`, `nafeza.amendment_requested`.

## Technical Implementation
- `src/views/FeesView.tsx` (screen), re-exported from `src/views/OperationsViews.tsx`.
- `src/utils/fees.ts`: `FEE_KINDS`, `normalizeKind`, `feeTiming`, `tariffFor`, `feeTotals`, `feeState`, `feeInvoice`; tests in `src/utils/fees.test.ts`.
- `src/App.tsx`: `handleNavigateToFee` stores the clicked document as `feePrefill`.

## Access note (December 2026)
- Amend & cancel fees is an Operations screen that finance can also open (`FINANCE_SHARED_OPS_VIEWS` in `src/utils/roles.ts`), so finance can approve or reject discounted, waived or above-limit fees and raise the fee invoice. Operations records; finance approves (not its own fee unless admin): a four-eyes control on fee revenue. For finance users the screen appears under the Operations heading in the sidebar.
- The Finance dashboard shows *Unbilled amend fees* and links to this screen only for roles that can open it.

## Cancellation fee rules (December 2026, PR 45)

- A booking cancellation fee needs a reason of a few words and an amount above zero (or a waiver).
- It is charged **once per booking**: a second one is flagged *Duplicate* in the register and refused at invoicing.
- It is charged **only on a cancelled booking**: if the booking is still active, ops or admin cancel it at invoicing (reason required, its open B/Ls cancelled with it); other roles are told to have it cancelled first.
