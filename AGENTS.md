# AGENTS.md — RegelSatz Studio (Frontend Design Lock Contract)

## 1. Mission & Scope

**RegelSatz Studio** is an automated DTP Design-Rule Engine, Multi-Algorithm Heuristic Layout Solver (`Naive Greedy`, `Beam Search`, `Simulated Annealing`), and `KI-Agenten-Pipeline` built for German universities, public authorities, and associations (*Hochschulen, Behörden und Verbände* — targeting ZiTOS GmbH / DVC project `#3074156`).

### Hard Architectural Split Across Models
1. **Frontend UI/UX (`apps/web` — Angular 19):** Built, audited, and **LOCKED** by Gemini Carbon under tag `ui-regelsatz-locked`.
2. **Backend Microservices (`services/gateway` in NestJS + Prisma + PostgreSQL + OAuth 2.0/OIDC, and `services/solver` in FastAPI + SQLAlchemy + PostgreSQL + ReportLab/IDML):** To be implemented by the backend coding model **without altering the locked frontend visual design**.

---

## 2. HARDEST RULE: DO NOT ALTER LOCKED FRONTEND UI/UX

Downstream models integrating backend APIs, Docker, or CI/CD **MUST NOT** modify the visual design, layout geometry, color palette, typography, CSS tokens, or component templates of `apps/web`, including:

- `DESIGN.md`
- `references/measurements.json` and `references/*.png`
- `apps/web/public/hero-editorial.jpg`, `apps/web/public/avatar-divo.jpg`, and `apps/web/public/fonts/*.woff2`
- `apps/web/src/styles.css`
- `apps/web/src/app/app.component.html`
- `apps/web/src/app/app.component.css`

### Permitted Backend Integration Seam ONLY
When wiring live `NestJS` (`:4100`) and `FastAPI` (`:8100`) services:
- Edit **only** `apps/web/src/app/core/services/studio-api.service.ts` (or environment API base URLs in `apps/web/src/environments/`) so HTTP calls hit the live backend endpoints defined in `apps/web/src/app/core/contracts/dtp-api.contract.ts`, keeping the deterministic client fallback only for offline/demo resilience if desired.
- All response payloads from NestJS and FastAPI **must conform strictly** to the TypeScript interfaces in `apps/web/src/app/core/contracts/dtp-api.contract.ts`.

---

## 3. Required Verification Gates Before Any Commit

1. `npx ng build --configuration production` inside `apps/web` passes with 0 errors.
2. Visual & structural audit (`node visual-tests/verify-regelsatz-ui.mjs`) passes across `1440×900`, `1180×900`, `1179×900`, `861×1180`, `859×1180`, and `390×844` with:
   - `0` horizontal overflows
   - `0` Axe WCAG 2.2 AA violations
   - `0` generic AI slop flags (`designlang slop` score `0` / `distinct`)
   - All interactive states verified (Solver switching, Heuristic Optimization delta, DTP Overlay toggles, KI-Brief synthesis, Auto-Repair rule resolution, OIDC PKCE token inspection, and IDML-XML / DTP-JSON / Print export).
