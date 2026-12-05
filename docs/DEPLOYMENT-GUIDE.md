# Deployment Guide

## 1. Deployment Architecture

Because ShipERP is currently a **pure client-side Single-Page Application (SPA)** with zero server routes or server-side secrets, the production build produces static HTML, CSS, and JavaScript assets in `dist/` that can be served by any static web host, CDN, or container reverse proxy.

> **Important:** Although `express` (`^4.21.2`) and `dotenv` (`^17.2.3`) are installed in `package.json`, **no `server.ts` or `"start"` script exists**. If server-side API routes or Gemini integration are added later, a `server.ts` Express entry point and `"start": "node server.ts"` (or built server JS) must be added.

---

## 2. Production Build Process

0. **Install dependencies:** `bun install` (or `npm install --legacy-peer-deps`; plain `npm install` fails with `ERESOLVE` on the esbuild peer range).
1. **Type-check and test:**
   ```bash
   npm run lint
   npx tsx --test src/utils/*.test.ts
   ```
2. **Build static bundle:**
   ```bash
   npm run build
   ```
   - Runs `vite build`.
   - Outputs compiled entry `dist/index.html` and hashed asset bundles under `dist/assets/`.
   - Executes the custom `copy-unbundled-src-assets` plugin in `vite.config.ts`, copying `src/assets/` to `dist/src/assets/` if present.
   - Note: `public/assets/aistudio/ShipERP_4_66db9365.html` (legacy HTML prototype in `public/`) is also copied into `dist/assets/aistudio/` by Vite's standard `public/` copy behavior unless removed before production publishing.
   - The main JS chunk is over 500 kB (Vite warns). It still works; code-splitting the large views is on the roadmap.
3. **Local production preview:**
   ```bash
   npm run preview
   ```

---

## 3. Environment & Runtime Requirements

- **HTTPS Required in Production:** `src/services/db.ts` (`hashPassword`) uses `window.crypto.subtle.digest('SHA-256', ...)`. Browsers only expose `crypto.subtle` in **secure contexts** (HTTPS or `localhost`). Over plain HTTP on a non-localhost domain, password hashing silently degrades to the insecure 32-bit fallback hash (`fallback_*`), and login hashes created under HTTPS will not match hashes created under plain HTTP.
- **Demo build vs. real install:** a normal `npm run build` creates only `admin@shiperp.local` / `Admin@123`, which must change the password at the first sign-in, and shows no credentials on the login screen. `VITE_DEMO=true npm run build` makes a demo build with the `ops@`, `finance@` and `hr@shiperp.local` users and the sign-in hints (use it for previews only). Users › Reset password gives a random one-time password. Databases created by an older build may still hold the demo users: disable them in Users.
- **Data lives in each browser:** everything is in `localStorage['shiperp.v1']` (about 5 MB per origin). There is no server copy and no in-app backup, so a cleared browser loses data. Until a backend exists, copy `shiperp.v1` out of DevTools to back up. Employee documents are stored base64 inside the database and fill the quota quickly.
- **Sandboxed hosts:** when the app runs inside a sandboxed viewer (such as the Claude preview artifact), `saveFile` hands downloads to the host's `downloads` capability instead of an `<a download>` link.
- **No Runtime Env Vars Required:** Currently `.env.example` keys (`GEMINI_API_KEY`, `APP_URL`) are unused by the compiled frontend bundle.
- **External Network Dependency:** `index.html` links Google Fonts (`https://fonts.googleapis.com/...`). In air-gapped or strictly offline maritime terminal deployments, font requests will time out gracefully and fall back to system sans/serif fonts.

---

## 4. Missing Production Readiness Artifacts

The repository currently has **no**:
- `Dockerfile` or container build configuration
- CI/CD pipelines (`.github/workflows/`, Cloud Build, etc.)
- Backend server (`server.ts`) or hosted database migration scripts
- `test` script or automated test run before build
- Automated asset pruning to exclude `/public/assets/aistudio/ShipERP_4_66db9365.html` from `dist/`
