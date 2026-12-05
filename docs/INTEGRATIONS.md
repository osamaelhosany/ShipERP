# Integrations & External Dependencies

## 1. Integration Status Overview

ShipERP currently operates **offline-capable within a single browser** without any live external HTTP APIs, cloud databases, or AI services connected at runtime.

| Integration / Service | Category | Current Status | Location / Evidence |
|---|---|---|---|
| `window.localStorage` | Browser Persistence | **Active** | `src/services/db.ts`, `App.tsx`, `Sidebar.tsx`, `AdminViews.tsx`, `DashboardView.tsx` |
| Web Crypto API (`crypto.subtle`, `randomUUID`) | Browser Cryptography | **Active** | `src/services/db.ts` (`hashPassword`, `uid`) |
| Browser Print / Save-as-PDF (`window.print`) | Browser Document Export | **Active** | `src/components/PrintModal.tsx`, `src/index.css` |
| Word `.docx` Document Engine (`jszip` + `DOMParser`) | Client-Side OOXML Export & Import | **Active** | `src/utils/docxHelper.ts`, `ShippingInstructionView.tsx` |
| Fillable PDF SI form (`pdf-lib`) | Client-Side AcroForm Export & Import | **Active** | `src/utils/siPdf.ts` (`generateSiPdf`, `parseSiPdf`), `ShippingInstructionView.tsx` |
| File downloads (`saveFile` / `saveCsv`) | Browser / Host Download | **Active** | `src/utils/saveFile.ts`; uses an `<a download>` link, or the host viewer's `downloads` capability inside a sandboxed preview |
| Egyptian Nafeza Portal (`nafeza.gov.eg`) | Customs Reference Link | **Static Hyperlink Only** | `src/views/AcidView.tsx` (`<a href="https://www.nafeza.gov.eg/en">`); rules and statuses modelled in `src/utils/nafeza.ts` |
| Google Fonts (`fonts.googleapis.com`) | Web Typography Stylesheet | **Active (CDN)** | `index.html` (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`) |
| Gemini API (`@google/genai`) | AI SDK | **Scaffolded / Unused** | Listed in `package.json`, `.env.example` (`GEMINI_API_KEY`), `metadata.json` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`); **0 imports in `src/`** |
| Express / Node Backend (`express`, `dotenv`, `tsx`) | Backend Server | **Scaffolded / Unused** | Listed in `package.json`; **no `server.ts` exists** (`tsx` used to run TypeScript test runner) |
| Animation Library (`motion`) | UI Animations | **Unused Dependency** | Listed in `package.json`; **0 imports in `src/`** |

---

## 2. Active Browser Integrations

### 2.1 Local Persistence (`localStorage`)
- **Key `shiperp.v1`:** Stores the entire serialized `ShipERPDatabase` JSON document (`src/services/db.ts`).
- **Key `shiperp.theme`:** Stores active theme (`'ocean'` or `'harbor'`).
- **Key `shiperp.font`:** Stores active font ID (`'system' | 'inter' | 'poppins' | 'ibm' | 'merriweather'`).
- **Key `shiperp.font`** is restored on reload by `App.tsx`.
- **Key `shiperp.dopen`:** Stores collapsed/expanded sidebar group map.
- **Key `shiperp.dashtab`:** Last department dashboard tab (`ops` | `finance` | `hr`).

### 2.2 Web Cryptography & Identity Generation
- `hashPassword(p)` in `src/services/db.ts` uses `crypto.subtle.digest('SHA-256', new TextEncoder().encode('shiperp:' + p))`.
- If running in an insecure context where `crypto.subtle` is undefined, it falls back to a non-cryptographic 32-bit string hash (`fallback_<int>`).
- `uid()` uses `crypto.randomUUID()` with a timestamp + `Math.random()` fallback.

### 2.3 Print & PDF Pipeline
- `PrintModal.tsx` invokes `window.print()`.
- `src/index.css` (`@media print`) hides all root DOM siblings (`body > * { visibility: hidden }`), reveals `.print-dialog` and descendants, and hides `.noprint` modal controls so browsers export clean A4/Letter maritime and accounting documents (B/L, Commercial Tax Invoice, Vendor Bill, Booking Confirmation Advice, SOLAS VGM Certificate, Cargo/DG Manifest, Client/Agent Statement, Tax & Financial Reports).

### 2.4 Client-Side `.docx` Generation & Parsing (`jszip`)
- `src/utils/docxHelper.ts` uses `JSZip` to generate OOXML `.docx` archives (`[Content_Types].xml`, `_rels/.rels`, `word/document.xml`) for Shipping Instructions and Shipping Declarations without requiring a server.
- On upload in `ShippingInstructionView.tsx` (moved from the bookings screen), `parseShippingDocx(file)` extracts `word/document.xml`, parses XML tables (`<w:tr>`) and `Key: Value` paragraphs (`<w:p>`) via browser `DOMParser`, and maps matched labels to booking form state.

### 2.5 Fillable PDF Shipping Instruction (`pdf-lib`)
- `src/utils/siPdf.ts` builds an AcroForm PDF (`SI_PDF_FORM_VERSION = 'ShipERP-SI-Form-v1'`) that a shipper can fill in Acrobat or a browser and send back.
- `parseSiPdf(file)` reads the returned form fields back into the SI, so customer data is not retyped. Covered by `siForm.test.ts`.

### 2.6 Downloads inside a sandboxed viewer
- All CSV, `.docx`, PDF and JSON exports go through `saveFile(blob, filename)`. In a normal browser it clicks a temporary `<a download>`; inside a sandboxed viewer that blocks downloads (such as the published preview), it asks the host's `downloads` capability to save the file and returns `'saved'` or `'declined'`.

---

## 3. Egyptian Nafeza Customs Portal Link

- In `src/views/AcidView.tsx`, ShipERP provides a direct external hyperlink to `https://www.nafeza.gov.eg/en` (`target="_blank" rel="noreferrer"`).
- `src/utils/nafeza.ts` holds the Nafeza rules ShipERP checks locally: the 19-digit ACID format (`validateAcid`), Egyptian port detection, ACID exemption reasons, required CargoX documents, delivery-order release steps and manifest filing statuses and methods.
- **There is no automated API integration with Nafeza or CargoX.** No CUSCAR/manifest file is generated for upload. Operators manually look up/verify 19-digit ACID numbers, importer tax IDs, exporter VAT/country codes, and manifest submissions in the external portal and record statuses and timestamps back into ShipERP (`db.acids`).

---

## 4. Unused / Scaffolded Integrations & Packages

Verification via repository-wide search (`grep -rnE '@google/genai|express|dotenv|motion|fetch\(|XMLHttpRequest|axios' src`) returned **zero matches**.

1. **`@google/genai` (`^2.4.0`) + `GEMINI_API_KEY`:**
   - Declared in `package.json`, `.env.example`, and `metadata.json` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`).
   - Not imported or called anywhere. Future AI capabilities (e.g., B/L OCR, HS code lookup, freight quote assistance) must be routed through a server-side API route (`/api/*`) in a future `server.ts` so `GEMINI_API_KEY` is never exposed to the browser.
2. **`express` (`^4.21.2`), `@types/express`, `dotenv` (`^17.2.3`):**
   - Installed to support a full-stack Node/Express server (`server.ts`) mounting Vite middlewares.
   - Currently absent from the codebase; Vite serves the frontend directly (`vite --port=3000 --host=0.0.0.0`).
3. **`motion` (`^12.23.24`):**
   - Installed in `package.json` but unused; transitions currently rely on Tailwind CSS utility classes (`transition-all`, `animate-spin`).

---

## 5. Third-Party Runtime Packages Actually Used in `src/`

| Package | Version | Usage in `src/` |
|---|---|---|
| `react` / `react-dom` | `^19.0.1` | Core UI rendering and hooks (`useState`, `useEffect`). |
| `lucide-react` | `^0.546.0` | All navigation, KPI card, form, and action icons across components and views. |
| `jszip` | `^3.10.2` | OOXML `.docx` generation and parsing in `src/utils/docxHelper.ts`. |
| `pdf-lib` | `^1.17.1` | Fillable SI/SD PDF generation and parsing in `src/utils/siPdf.ts`. |
| `@tailwindcss/vite` / `tailwindcss` | `^4.3.3` | Utility CSS compilation (`@import "tailwindcss";` in `src/index.css`). |
