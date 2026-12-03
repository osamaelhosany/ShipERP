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
- [Features Catalog](./FEATURES/README.md) — Index of all 28 implemented features across Operations (including Pre-Booking Shipping Instructions `.docx` & VGM), the 8-module Accounting Department, HR, Admin, and Document Printing, with status and RBAC matrix.
- [User Flows & Workflows](./USER-FLOWS/README.md) — End-to-end business workflows with Mermaid sequence diagrams and flowcharts.

### 3. Technical Reference
- [API Documentation](./API-DOCUMENTATION.md) — Clarification of HTTP API absence, internal client-side data/service APIs (`services/db.ts`, `utils/calculations.ts`, `utils/docxHelper.ts`), and Browser Web APIs used.
- [Data Models](./DATA-MODELS.md) — Full entity reference for `ShipERPDatabase` (`shiperp.v1`), field tables, relationships, and validation rules.
- [Integrations](./INTEGRATIONS.md) — Assessment of external links (Egyptian Nafeza portal), `.docx` generation/parsing via `jszip`, browser storage/crypto/clipboard/print APIs, and unused/scaffolded dependencies (`@google/genai`, `express`).
- [UI/UX Guide](./UI-UX-GUIDE.md) — Design tokens, Ocean Light & Harbor Dark themes, typography, layout conventions, print CSS, and screen inventory.

### 4. Engineering Guides & Assessment
- [Developer Onboarding Guide](./DEVELOPER-ONBOARDING.md) — Prerequisites, local setup, debugging tips, coding conventions, and step-by-step guide to adding new features.
- [Configuration Guide](./CONFIGURATION-GUIDE.md) — `vite.config.ts`, `tsconfig.json`, `metadata.json`, `.env.example`, `localStorage` keys, and runtime settings.
- [Testing Guide](./TESTING-GUIDE.md) — Existing Node.js unit test suite (`src/utils/calculations.test.ts`), how to run tests, and coverage gaps.
- [Deployment Guide](./DEPLOYMENT-GUIDE.md) — Static production build (`vite build`), asset copying plugin, preview server, and environment constraints.
- [Project Assessment & Findings](./PROJECT-ASSESSMENT.md) — Prioritized audit (Critical, High, Medium, Low) of remaining technical debt, security limitations, and incomplete UI behaviors.
- [Development Roadmap](./DEVELOPMENT-ROADMAP.md) — Recommended next engineering tasks ordered by priority and risk.

---

## Quick Start for New Developers

```bash
# 1. Install dependencies
npm install

# 2. Start development server on http://localhost:3000
npm run dev

# 3. Type-check
npm run lint

# 4. Run unit tests
npx tsx --test src/utils/calculations.test.ts

# 5. Build for production
npm run build
```

**Default Demo Administrator Credentials** (seeded in `src/services/db.ts`):
- **Email:** `admin@shiperp.local`
- **Password:** `Admin@123`
- **Persistence:** Browser `localStorage` (`shiperp.v1`)
