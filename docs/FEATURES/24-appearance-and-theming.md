# FEAT-24: Appearance, Themes & Typography

## Feature Information
- **Feature Name:** Appearance, Themes & Typography
- **Feature ID:** `FEAT-24`
- **Description:** Dual-theme visual engine (**Ocean Light** and **Harbor Dark**) accessible from LoginScreen, Header, and Appearance settings, paired with a 5-family interface typography selector.
- **Business Purpose:** Support crisp daytime port/office readability (`Ocean Light`) and low-light bridge/night-shift ergonomics (`Harbor Dark`), plus user-selectable typography.
- **Target User / Actor:** All users.
- **Implementation Status:** Implemented.

## User Experience
- **Accessibility:**
  - Theme Switcher dropdown on `LoginScreen.tsx` and `Header.tsx`.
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
- **Font Persistence on Reload:** `App.tsx` restores `shiperp.theme` on mount, but does **not** restore `shiperp.font` on page reload (`document.body.style.fontFamily` is only set inside `AppearanceView:handleSelectFont` when clicked).
- **Adding Theme Tokens:** Define additional CSS variables inside `:root, :root[data-theme="ocean"]` and `:root[data-theme="harbor"]` in `src/index.css`.
