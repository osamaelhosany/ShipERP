# API & Service Layer Documentation

## 1. Executive Summary

ShipERP is currently a **100% client-side Single-Page Application (SPA)**. An inspection of the entire `src/` directory, `package.json`, `vite.config.ts`, and `metadata.json` confirms:

- **HTTP REST / GraphQL Endpoints:** **0 implemented** (no `server.ts`, no Express routes, no `fetch()`, `axios`, or `XMLHttpRequest` calls anywhere in `src/`).
- **Backend Server:** None running. Although `express` (`^4.21.2`) and `dotenv` (`^17.2.3`) are listed in `package.json`, no server entry point exists.
- **AI Endpoints:** None implemented. `@google/genai` (`^2.4.0`) is installed and `metadata.json` declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`, but no client or server code invokes it.

All data persistence, sequential numbering, business calculations, `.docx` file processing, and state synchronization operate through **internal TypeScript service APIs** (`src/services/db.ts`, `src/utils/calculations.ts`, and `src/utils/docxHelper.ts`) backed by Browser Web APIs (`localStorage`, Web Crypto API, DOMParser/Blob, Clipboard API, Print API).

---

## 2. Internal Database & State Service API (`src/services/db.ts`)

### 2.1 Constants

| Export | Type | Value / Summary |
|---|---|---|
| `KEY` | `string` | `'shiperp.v1'` (Primary `localStorage` persistence key) |
| `PORTS_LIST` | `string[]` | 7 default ports (`EGALY Alexandria`, `EGDAM Damietta`, `EGPSD Port Said`, `ITGOA Genoa`, `DEHAM Hamburg`, `CNSHA Shanghai`, `AEJEA Jebel Ali`) |
| `VESSELS_LIST` | `string[]` | `['MV Nile Star', 'MV Delta Trader', 'MV Pharos']` |
| `IMDG_CLASSES` | `string[]` | 20 standardized IMO dangerous goods classes (`1.1` through `9`) |
| `VENDOR_TYPES` | `string[]` | 12 maritime vendor categories (`Shipping line (liner)`, `Trucking / haulage`, etc.) |

---

### 2.2 Lifecycle & Persistence Functions

#### `loadDatabase(): Promise<ShipERPDatabase>`
- **Behavior:** Returns an in-memory `cachedDb` reference if already loaded. Otherwise reads `localStorage.getItem('shiperp.v1')`, validates `parsed.schema_version === 1 && parsed.branches && parsed.users`, backfills missing `bills`, `rate_history`, and `shipping_instructions` arrays on older payloads, caches and returns it. If missing, corrupt, or invalid, calls `createInitialDatabase()`, persists it via `saveDatabase()`, and returns the seeded database.
- **Errors:** Logs `console.warn` on `JSON.parse` failure and falls back to re-seeding.

#### `saveDatabase(db: ShipERPDatabase): void`
- **Parameters:** `db: ShipERPDatabase` — full updated state object.
- **Behavior:** Updates `cachedDb`, serializes `db` with `JSON.stringify(db)` into `localStorage.setItem('shiperp.v1', ...)`, and calls `notifyDbChanged()`.
- **Errors:** Catches `localStorage` errors (e.g., `QuotaExceededError`) and logs via `console.error`, still notifying subscribers in memory.

#### `resetDatabase(): Promise<ShipERPDatabase>`
- **Behavior:** Removes `'shiperp.v1'` from `localStorage`, calls `createInitialDatabase()`, persists the fresh seed via `saveDatabase()`, and returns it.

#### `createInitialDatabase(): Promise<ShipERPDatabase>`
- **Behavior:** Seeds `schema_version: 1` with 2 branches (`ALY`, `DAM`), 1 default admin user (`admin@shiperp.local` / `Admin@123` hashed with SHA-256), 5 FX rates + dated `rate_history`, 7 service items, 3 storage locations, 3 DG goods, 2 customers, 2 agents, 2 vendors, 8 Chart of Accounts entries across all 6 account types, 1 sample vendor bill (`BILL-...`), fee tariffs, KPI settings, company branding, invoice layout template, 1 confirmed booking (`BKG-ALY-YYYY-00001`), 1 linked reference (`REF-...`), 1 UCR (`UCR-...`), 1 unpaid freight invoice (`INV-...`), 1 draft B/L (`BL-...`), 1 container `gate_in` move, and 1 initial audit entry (`system.init`).

---

### 2.3 Pub/Sub Reactivity

#### `subscribeToDb(fn: () => void): () => void`
- **Behavior:** Registers a callback in an internal `Set<() => void>` and returns an unsubscribe cleanup function. Used by `App.tsx` on mount.

#### `notifyDbChanged(): void`
- **Behavior:** Synchronously invokes all registered listeners, wrapping each in `try/catch` (`console.error` on exception).

---

### 2.4 Domain Helpers & Generators

| Signature | Purpose | Implementation Notes |
|---|---|---|
| `uid(): string` | Unique ID generator | Uses `crypto.randomUUID()` when available; falls back to `'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9)`. |
| `nowIso(): string` | ISO-8601 UTC timestamp | `new Date().toISOString()`. |
| `hashPassword(p: string): Promise<string>` | Password digest | SHA-256 hex digest of `'shiperp:' + p` via `crypto.subtle.digest`. Falls back to deterministic 32-bit integer hash prefixed `'fallback_'` if Web Crypto is unavailable. |
| `seq(db: ShipERPDatabase, code: string, branchCode: string): string` | Sequential document numbering | Mutates `db.seq[`${code}-${branchCode}`]`, increments counter, returns `${code}-${branchCode}-${YYYY}-${0000N}`. |
| `logAudit(db: ShipERPDatabase, action: string, detail: string, currentUserEmail = 'system'): void` | Audit trail recorder | Unshifts `AuditEntry` onto `db.audit` and caps array length at **200** entries. |
| `getBranchCode(db: ShipERPDatabase, branchId?: string): string` | Branch code resolver | Looks up `branch.code` in `db.branches`; defaults to `'HQ'`. |
| `createNewReference(db, name, customer, type, branchId, userEmail = 'system'): ReferenceItem` | Shipment file factory | Generates `REF-...` sequence, pushes onto `db.refs`, returns created `ReferenceItem`. |
| `createNewUcr(db, booking, userEmail = 'system'): UcrItem` | WCO UCR factory | Generates `UCR-...` sequence linked to `booking.ref_id`, pushes onto `db.ucrs`, returns created `UcrItem`. |

---

## 3. Calculation Engine API (`src/utils/calculations.ts`)

All monetary calculations use integer **minor units** (cents / piastres = `Math.round(val * 100)`) to avoid IEEE-754 floating-point drift.

### 3.1 Constants & Monetary Precision

| Export | Signature / Value | Description |
|---|---|---|
| `TARIFF` | `{'20GP': '950.00', '40GP': '1600.00', '40HC': '1750.00'}` | Standard FCL ocean freight rates (USD). |
| `LCL_CBM_RATE` | `'85.00'` | Standard LCL freight rate per cubic meter (USD). |
| `toMinor(s)` | `(s: string \| number \| undefined \| null) => number` | Converts decimal string/number to integer minor units (`NaN` -> `0`). |
| `fromMinor(n)` | `(n: number) => string` | Formats integer minor units to fixed 2-decimal string (e.g., `195050` -> `'1950.50'`). |

### 3.2 Freight, Capacity & Invoice Formulas

| Function | Parameters | Return | Business Rule |
|---|---|---|---|
| `calculateLinerFreight` | `(cargoMode: 'fcl'\|'lcl', containerType='20GP', qty=1, cbm=1)` | `string` | FCL: `TARIFF[containerType] * Math.max(1, qty)` (defaults to `'950.00'` if type unknown). LCL: `85.00 * Math.max(cbm, 1)`. |
| `calculateCharterFreight` | `(dailyRate='12000.00', days=10)` | `string` | `toMinor(dailyRate) * Math.max(1, days)`. |
| `calculateTeu` | `(cargoMode: 'fcl'\|'lcl', containerType='20GP', qty=1)` | `number` | Returns `0` for LCL; `1 * qty` if `containerType` starts with `'20'`, else `2 * qty`. |
| `calculateInvoiceTotals` | `(lines: InvoiceLineCalc[], isTaxable: boolean, taxRatePercent: string\|number)` | `{ sub: number; tax: number; total: number }` | Sums `Math.round(toMinor(unit) * Math.max(0, qty))` into `sub`; sums lines where `line.tx === true` into `taxableBase`; applies `taxRatePercent` only if `isTaxable === true`. |

### 3.3 FX, Profitability, Customs & HR Formulas

| Function | Parameters | Return | Business Rule |
|---|---|---|---|
| `getRateOf` | `(code: string, rates: Array<{code: string; rate: string}>)` | `number` | Returns `1` for `'EGP'`; case-insensitive lookup in `rates`; `0` if missing. |
| `getRateOfForDate` | `(code: string, date: string, rates=[], rateHistory=[])` | `number` | Returns `1` for `'EGP'`; searches `rateHistory` for most recent entry with `h.code === code && h.date <= date`; falls back to `getRateOf(code, rates)`. |
| `convertToEgp` | `(amount, currencyCode, rateOverride?, rates=[])` | `number` | Returns `toMinor(amount)` for `'EGP'`; otherwise multiplies `toMinor(amount)` by `rateOverride` (if `> 0`) or `getRateOf(currencyCode, rates)` (minor EGP units). |
| `calculateNetProfit` | `(revEgpMinor, directCostEgpMinor, overheadPct=0, extraExpenseEgpMinor=0, taxPct=0)` | `{ gross, oh, ex, preTax, tx, net }` | `gross = rev - directCost`; `oh = round(rev * overheadPct / 100)`; `preTax = gross - oh - ex`; `tx = preTax > 0 ? round(preTax * taxPct / 100) : 0`; `net = preTax - tx`. |
| `calculateAcidDeadline` | `(etaIsoString?, vtype='other', status?, nowMs=Date.now())` | `{ text, overdue, hours, badgeClass } \| null` | Returns `null` if `!etaIsoString`, invalid date, or status in `['manifest_submitted', 'accepted', 'cleared']`. Short-sea lead time = `48h`, standard = `72h` before ETA. |
| `calculateKpiBonus` | `(doneCount, totalCount, bonusRateEgpMinor, minCompletionPct, targetMinTransactions)` | `{ qualified, pct, bonus }` | `pct = round((doneCount * 100) / totalCount)`. Qualified if `totalCount > 0 && doneCount >= targetMinTransactions && pct >= minCompletionPct`. Bonus = `doneCount * bonusRateEgpMinor`. |

---

## 4. Word `.docx` Document Engine (`src/utils/docxHelper.ts`)

| Function | Parameters | Return | Purpose |
|---|---|---|---|
| `generateShippingDocxBlob` | `(data: Partial<ShippingInstructionDoc>, companyName?: string)` | `Promise<Blob>` | Builds an OOXML `.docx` ZIP package (`[Content_Types].xml`, `_rels/.rels`, `word/document.xml`) with two-column structured Shipping Instruction / Declaration tables via `JSZip`. |
| `downloadShippingDocx` | `(data: Partial<ShippingInstructionDoc>, companyName?: string, filename?: string)` | `Promise<void>` | Triggers browser download of the generated `.docx` file. |
| `parseShippingDocx` | `(file: File)` | `Promise<ParsedShippingDocxResult>` | Reads `word/document.xml` from uploaded `.docx`, extracts `<w:tr>` label/value cells and `<w:p>` `Key: Value` lines via `DOMParser`, maps aliases onto `ShippingInstructionDoc` fields, and returns `{ docType, fields, matchedKeys, rawText }`. |

---

## 5. Browser Web APIs Used

| Browser API | Call Sites | Purpose |
|---|---|---|
| `window.localStorage` | `src/services/db.ts`, `src/App.tsx`, `src/components/Sidebar.tsx`, `src/views/AdminViews.tsx` | Persists `shiperp.v1`, `shiperp.theme`, `shiperp.font`, and `shiperp.dopen`. |
| `crypto.subtle.digest` & `crypto.randomUUID` | `src/services/db.ts` | SHA-256 password hashing and RFC-4122 UUID generation. |
| `DOMParser`, `File.arrayBuffer`, `Blob`, `URL.createObjectURL` | `src/utils/docxHelper.ts` | Client-side `.docx` Word document generation and parsing without a backend. |
| `navigator.clipboard.writeText` | `src/views/AcidView.tsx` | Copies 19-digit ACID numbers to OS clipboard. |
| `window.print` | `src/components/PrintModal.tsx` | Triggers browser print / Save-as-PDF dialog for maritime & accounting documents. |
| `window.alert` / `window.confirm` | `BookingsView.tsx`, `BlsView.tsx`, `AccountingView.tsx`, `OperationsViews.tsx`, `BillsView.tsx`, `InvoicesView.tsx`, `ShippingInstructionView.tsx` | Credit risk confirmation, form validation, and destructive-action prompts. |

---

## 6. Planned / Missing API Endpoints for Future Backend Migration

To transition ShipERP from a single-browser prototype to a multi-user production system, a REST/JSON backend (e.g., mounted via Express in `server.ts`) would need endpoints corresponding to these domains:
- `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/change-password`, `GET /api/auth/me`
- `GET/POST/PATCH /api/shipping-instructions`, `POST /api/bookings`, `POST /api/bookings/:id/confirm`, `POST /api/bookings/:id/cancel`, `POST /api/bookings/:id/vgm`
- `GET/POST/PATCH /api/bls`, `POST /api/bls/:id/approve`, `POST /api/bls/:id/issue`, `POST /api/bls/:id/release`
- `GET/POST/PATCH /api/acids` & Nafeza customs gateway webhook/polling
- `GET/POST/PATCH /api/invoices`, `POST /api/invoices/:id/pay`, `GET/POST/PATCH /api/bills`, `POST /api/bills/:id/pay`
- `GET/POST/PATCH/DELETE /api/accounts`, `GET/POST /api/transactions`, `POST /api/reconciliations`
- `GET/POST /api/rates`, `GET/POST /api/rate-history`, `GET /api/reports/taxes`, `GET /api/reports/financial`
- `GET/POST /api/references`, `GET/POST /api/ucrs`, `GET/POST /api/container-moves`, `GET/POST /api/fees`, `GET/POST /api/costs`
- `GET/POST/PATCH /api/admin/{company,branches,users,templates}`, `GET /api/audit`

