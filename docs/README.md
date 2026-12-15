# ShipERP — Complete Project & Developer Handover Documentation

Welcome to the developer handover package for **ShipERP** (`Remix ShipERP - Shipping Line Suite`), a client-side Maritime Shipping Line & Liner Operations ERP single-page application built with React 19, TypeScript, Vite, and Tailwind CSS v4.

> **Verification Scope:** Every document in this `docs/` directory is derived strictly from inspecting the actual source code, configuration files, and assets in this repository. No unimplemented backend endpoints, external API integrations, or AI features are fabricated.

---

## Documentation Index

### 1. Architecture & Structure
- [Project Overview](./PROJECT-OVERVIEW.md) — Business purpose, target users, core capabilities, supported platforms, and technology stack.
- [System Architecture](./SYSTEM-ARCHITECTURE.md) — Client-side SPA architecture, state/storage engine, module communication, authentication model, and Mermaid diagrams.
- [Project Structure](./PROJECT-STRUCTURE.md) — Complete directory and file inventory with responsibilities, relationships, and criticality ratings.

### 2. Features & Business Workflows
- [Features Catalog](./FEATURES/README.md) — Index of all 35 features (FEAT-01 to FEAT-35) grouped by department: Operations, Import (FEAT-35), Finance (ledger, receivables, payables, custodies, treasury, banks and cheques, fixed assets, tax rates, reports), HR, Admin and documents, with write roles and the sidebar map.
- [User Flows & Workflows](./USER-FLOWS/README.md) — 12 end-to-end workflows (WF-01 to WF-12), from booking to cargo release through custody, the treasury day book, KPI and commission cycle and month-end close and the import file from pre-alert to close, with Mermaid diagrams.

### 3. Technical Reference
- [API Documentation](./API-DOCUMENTATION.md) — No HTTP API yet; internal APIs of `services/db.ts`, `utils/calculations.ts`, document import/export and every domain module (ledger, receivables, payables, banking, treasury, custody, assets, tax rates, HR, roles, master data), plus browser APIs used.
- [Data Models](./DATA-MODELS.md) — Full entity reference for `ShipERPDatabase` (`shiperp.v1`), field tables, relationships, and validation rules.
- [Integrations](./INTEGRATIONS.md) — Nafeza (link and locally checked rules), `.docx` via `jszip`, fillable PDF via `pdf-lib`, downloads in sandboxed viewers, browser storage/crypto/print APIs, and unused dependencies (`@google/genai`, `express`).
- [UI/UX Guide](./UI-UX-GUIDE.md) — Design tokens and chart colours, themes, typography, layout, print layouts, the 47-screen inventory by department, and the dd/mm/yyyy date rules.

### 4. Engineering Guides & Assessment
- [Developer Onboarding Guide](./DEVELOPER-ONBOARDING.md) — Prerequisites, local setup, debugging tips, coding conventions, and step-by-step guide to adding new features.
- [Configuration Guide](./CONFIGURATION-GUIDE.md) — `vite.config.ts`, `tsconfig.json`, `metadata.json`, `.env.example`, `localStorage` keys, and runtime settings.
- [Testing Guide](./TESTING-GUIDE.md) — The 30 unit-test files (149 tests) in `src/utils/`, how to run them, a manual smoke checklist, and coverage gaps.
- [Deployment Guide](./DEPLOYMENT-GUIDE.md) — Static production build (`vite build`), asset copying plugin, preview server, and environment constraints.
- [Project Assessment & Findings](./PROJECT-ASSESSMENT.md) — Prioritized audit (Critical, High, Medium, Low) of remaining technical debt, security limitations, and incomplete UI behaviors.
- [Development Roadmap](./DEVELOPMENT-ROADMAP.md) — Recommended next engineering tasks ordered by priority and risk, including shipping-industry gaps (e-invoicing, D&D, EDI, Nafeza files).

---

## Quick Start for New Developers

```bash
# 1. Install dependencies (plain `npm install` fails on an esbuild peer conflict)
bun install            # or: npm install --legacy-peer-deps

# 2. Start development server on http://localhost:3000
npm run dev

# 3. Type-check
npm run lint

# 4. Run unit tests
npx tsx --test src/utils/*.test.ts

# 5. Build for production
npm run build
```

**Sign-in.** A normal build has one user, `admin@shiperp.local` / `Admin@123`, who must set a new password at the first sign-in. A demo build (`VITE_DEMO=true npm run dev` or `VITE_DEMO=true npm run build`) also seeds one user per department and lists them on the login screen:

| Department | Email | Password |
|---|---|---|
| Admin (everything) | `admin@shiperp.local` | `Admin@123` |
| Operations | `ops@shiperp.local` | `Ops@123` |
| Finance | `finance@shiperp.local` | `Finance@123` |
| HR | `hr@shiperp.local` | `Hr@123` |

**Persistence:** Browser `localStorage` (`shiperp.v1`). Clearing it re-seeds the demo data.

See [CHANGELOG.md](./CHANGELOG.md) for what changed in the latest documentation update.
