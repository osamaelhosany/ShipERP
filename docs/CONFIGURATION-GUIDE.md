# Configuration Guide

## 1. Build & TypeScript Configuration

### `package.json` Scripts
| Script | Command | Purpose |
|---|---|---|
| `dev` | `vite --port=3000 --host=0.0.0.0` | Runs the Vite dev server bound to all interfaces on port `3000`. |
| `build` | `vite build` | Produces production static assets in `dist/`. |
| `preview` | `vite preview` | Serves the built `dist/` bundle locally for smoke testing. |
| `clean` | `rm -rf dist server.js` | Removes build output directories/files. |
| `lint` | `tsc --noEmit` | Runs TypeScript type-checking across the workspace (no ESLint). |

There is no `test` script. Run the 25 unit-test files with `npx tsx --test src/utils/*.test.ts`. Install dependencies with `bun install` (or `npm install --legacy-peer-deps`): a plain `npm install` fails on the Vite 8 / `esbuild ^0.25` peer conflict.

### `vite.config.ts`
- **Plugins:** `@vitejs/plugin-react`, `@tailwindcss/vite`, plus custom `copy-unbundled-src-assets` build hook that copies `src/assets/` into `dist/src/assets/` during `vite build` if `src/assets` exists.
- **Path Alias:** `@` resolves to the repository root (`path.resolve(__dirname, '.')`).
- **HMR & File Watching Control:**
  - `server.hmr = process.env.DISABLE_HMR !== 'true'`
  - `server.watch = process.env.DISABLE_HMR === 'true' ? null : {}`

### `tsconfig.json`
- Targets `ES2022` with `DOM` and `DOM.Iterable` libs, `module: ESNext`, `moduleResolution: bundler`, `jsx: react-jsx`, `allowImportingTsExtensions: true`, `noEmit: true`, `skipLibCheck: true`.
- Excludes `dist/`.

---

## 2. Environment Variables (`.env.example`)

`.env` files are git-ignored (`.gitignore` ignores `.env*` except `!.env.example`). Current `.env.example` declares:

| Variable | Declared Purpose | Currently Used in Codebase? |
|---|---|---|
| `GEMINI_API_KEY` | Gemini AI SDK credential (for server-side usage) | **No** — `@google/genai` is not imported in `src/` |
| `APP_URL` | Hosted Cloud Run / deployment base URL | **No** — no backend/OAuth callbacks exist |
| `DISABLE_HMR` | Read by `vite.config.ts` (`'true'` disables HMR and watcher) | **Yes** (build/dev tooling only) |
| `VITE_DEMO` | `'true'` makes a **demo build**: seeds the demo department users (`ops@`, `finance@`, `hr@shiperp.local`), lists the demo sign-ins on the login screen and lets the first admin skip the forced password change. Read at build time by `src/utils/demo.ts` (`DEMO_MODE`). Leave unset for any real install. | **Yes** (not in `.env.example`; set it on the command line: `VITE_DEMO=true npm run build`) |

> **Security Note:** Never expose secrets via `VITE_*` client environment variables. When backend routes or Gemini API calls are added in future work, read `GEMINI_API_KEY` exclusively on the server side (`server.ts`).

---

## 3. Application Metadata & HTML Entry (`metadata.json`, `index.html`)

- **`metadata.json`:**
  - `"name": "Remix ShipERP - Shipping Line Suite"`
  - `"requestFramePermissions": []`
  - `"majorCapabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]` *(declared capability; currently unimplemented)*
- **`index.html`:**
  - Sets viewport, `<title>ShipERP - Shipping Line Suite</title>`, SEO/OpenGraph/Twitter meta tags, and Google Fonts stylesheet links (`IBM Plex Sans`, `Inter`, `Merriweather`, `Poppins`).

---

## 4. Client Runtime Configuration (`localStorage`)

| Key | Allowed Values | Owner / Writers | Reader(s) |
|---|---|---|---|
| `shiperp.v1` | JSON (`ShipERPDatabase`, `schema_version: 1`) | `src/services/db.ts` (`saveDatabase`, `resetDatabase`) | `src/services/db.ts` (`loadDatabase`) |
| `shiperp.theme` | `'ocean'` \| `'harbor'` | `App.tsx`, `AdminViews.tsx` (`AppearanceView`) | `App.tsx` (mount), `AppearanceView` |
| `shiperp.font` | `'system'` \| `'inter'` \| `'poppins'` \| `'ibm'` \| `'merriweather'` | `AdminViews.tsx` (`AppearanceView`) | `App.tsx` (mount, falls back to the first user's `prefs.font`), `AppearanceView` |
| `shiperp.dopen` | JSON map of sidebar group name → open (`boolean`) | `src/components/Sidebar.tsx` | `src/components/Sidebar.tsx` |
| `shiperp.dashtab` | Department dashboard tab (`'ops'` \| `'finance'` \| `'hr'`; ignored if the user's role can't see it) | `src/views/DashboardView.tsx` | `src/views/DashboardView.tsx` |

> There is no branch preference any more: the header branch selector was removed and `selectedBranch` is always `'all'`. Users see all branches; per-document branch is chosen on the document.
