# FEAT-24: Appearance, Themes & Typography

## Feature Information
- **Feature Name:** Appearance, Themes & Typography
- **Feature ID:** `FEAT-24`
- **Description:** Dual-theme visual engine (**Ocean Light** and **Harbor Dark**) chosen in Admin › Appearance, paired with a 5-family interface typography selector.
- **Business Purpose:** Support crisp daytime port/office readability (`Ocean Light`) and low-light bridge/night-shift ergonomics (`Harbor Dark`), plus user-selectable typography.
- **Target User / Actor:** All users.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Theme is chosen only in Admin › Appearance (the header and login-card selectors were removed).
  - Full Appearance panel: Sidebar -> **Admin** -> **Appearance** (`currentView === 'appearance'`).
- **Theme Options (`THEME_OPTIONS` in `Header.tsx`):**
  - `ocean`: **Ocean Light** (light mode — `#eaf1f6` canvas, `#ffffff` surfaces, `#0f6cbd` primary accent, `#0b2a45` navy sidebar).
  - `harbor`: **Harbor Dark** (dark mode — `#0b1520` canvas, `#13232f` surfaces, `#4aa3e0` primary accent, `#07111a` deep navy sidebar).
- **Typography Options (`AppearanceView`):**
  - `system`: System Default Sans (`SF / Segoe UI / Roboto`)
  - `inter`: Inter
  - `poppins`: Poppins
  - `ibm`: IBM Plex Sans
  - `merriweather`: Merriweather (Serif)

## Technical Implementation
- **Source Files:** `src/index.css`, `src/components/Header.tsx`, `src/components/LoginScreen.tsx`, `src/views/AdminViews.tsx` (`AppearanceView`), `src/App.tsx`.
- **Persistence & Application:**
  - Theme key stored in `localStorage['shiperp.theme']` and applied via `document.documentElement.setAttribute('data-theme', themeKey)`. Any unknown/legacy stored value normalizes to `'ocean'`.
  - Font ID stored in `localStorage['shiperp.font']` and applied inline to `document.body.style.fontFamily`.

## Feature Dependencies
- Google Fonts loaded in `index.html` (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`).
- All views and shell components use CSS custom properties (`--bg`, `--sf`, `--ink`, `--mut`, `--ln`, `--ac`, `--ac2`, `--ok`, `--rd`, `--nav`, `--nav2`, `--navt`, `--onac`).

## Developer Notes
- **Resolved:** `App.tsx` restores the saved font on start-up through `applyFont` (`src/utils/appearance.ts`, tested in `appearance.test.ts`).
- **Adding Theme Tokens:** Define additional CSS variables inside `:root, :root[data-theme="ocean"]` and `:root[data-theme="harbor"]` in `src/index.css`.

## Document print layouts
- **Admin › Appearance → Document Print Layouts:** choose layout **A**, **B** or **C** for the booking confirmation, the bill of lading, the cargo manifest, the receipt voucher and the payment voucher, per company (`db.print_layouts`). Vouchers: A classic voucher, B modern, C two copies per page (original and accounts copy) with a cut line. All layouts are A4 and English only.
- Source: `src/components/documents/printLayouts.ts` (`LAYOUT_OPTIONS`, HTML builders), `voucherLayouts.ts` (`VOUCHER_LAYOUT_OPTIONS`; data from `src/utils/vouchers.ts`, tested in `vouchers.test.ts`), `printLayouts.css`, `PrintLayoutDocs.tsx`, `src/utils/printData.ts` (`resolveLayouts`, print data mapping, tested in `printData.test.ts`).

## Dates
- Every date is shown and typed as **dd/mm/yyyy** without time, whatever the browser locale (`src/utils/dates.ts`: `fmtDate`, `fmtDateOr`, `parseDmy`, `toIsoDate`, `isoDay`; `src/components/DateInput.tsx`). Storage stays ISO `YYYY-MM-DD`.

## Updates (8 December 2026)

- **Invoice designs:** pick which of the five presets or saved invoice designs prints invoices, or none (standard print); open the invoice designer (FEAT-17).
- **Import department documents:** live A4 previews of the four import designs (Classic, Modern, Minimal, Compact) for any import document; the choice applies to the whole company and is the same setting as Import › Print documents (`db.print_layouts.import`, FEAT-35).
- **Document headers** (`DocHeadersPanel.tsx`, `docHeaders.ts`, `db.doc_headers`): per document, grouped Operations (shipping instruction, shipping declaration, booking confirmation, B/L, cargo manifest, VGM declaration, import documents) and Finance (receipt voucher, payment voucher, debit / credit notes, cheque vouchers, vendor bill, statements of account, reports and ledgers), print the logo or not, its height, and which company details print in a chosen order, with a live preview. The details come from the company print profile.

## Tables and inputs (December 2026, PRs 39 and 43)

Every table is sortable by clicking its column headers (`utils/tableSort.ts`, loaded in `main.tsx`). Date fields keep room for the calendar icon and inputs never overflow their cell.
