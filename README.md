# RegelSatz Studio — Regelbasierte DTP-Automatisierung, Heuristischer Layout-Löser & KI-Agenten-Pipeline

[![RegelSatz Studio CI](https://github.com/divorahim13/regelsatz-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/divorahim13/regelsatz-studio/actions/workflows/ci.yml)

**RegelSatz Studio** ist eine Full-Stack-Microservice-Plattform für die automatisierte Erstellung, regelbasierte Prüfung und maschinelle Übergabe (Adobe InDesign **IDML-XML**, **Canonical DTP-JSON AST** und **DIN-A4-PDF**) institutioneller Publikationen für **Hochschulen, Behörden und Verbände** im DACH-Raum.

---

## Vorschau (Verifizierte Live-Screenshots)

| DIN-A4-Dokumenteditor & 11-Baustein-Bibliothek (`Angular 19`) | Heuristischer Layout-Löser (`Naive Greedy` vs. `Beam` vs. `Simulated Annealing`) |
|---|---|
| ![Dokumenteditor & Bausteine](./visual-tests/actual/desktop-1440-blocks.png) | ![Heuristischer Layout-Löser & Score-Gauge](./visual-tests/actual/desktop-1440-rules-gauge.png) |

| Maschineller Export (`IDML-XML` / `DTP-JSON` / `PDF`) & `OAuth 2.0 / OIDC PKCE (S256)` |
|---|
| ![IDML-XML & OAuth 2.0 OIDC PKCE](./visual-tests/actual/desktop-1440-idml-oidc.png) |

---

## Architektur & Technologie-Stack

| Schicht | Technologie | Verantwortung |
|---|---|---|
| **Frontend Studio** (`apps/web`, `:4200`) | **Angular 19** (Standalone + Signals), self-hosted `Inter` `.woff2`, `0` CDN-Abhängigkeiten | DIN-A4-Dokumenteditor, 12-Spalten-Satzraster & 3-mm-Beschnittvorschau, 11-Baustein-Bibliothek, Heuristik-Score-Gauge, KI-Prompting, IDML/JSON/PDF-Export |
| **API Gateway & Auth** (`services/gateway`, `:4100`) | **NestJS 11**, TypeScript (strict), Zod, `pg` (parametrisiertes SQL) | **OAuth 2.0 / OIDC Authorization Code + PKCE (`S256`)** mit **RS256-JWT & JWKS**, RBAC (`dtp_engineer` vs. `publikations_pruefer`), Optimistic Locking (`409 Conflict`), Sliding-Window Rate-Limiting (`429`), Persistenz & Audit-Log |
| **DTP-Solver & KI-Service** (`services/solver`, `:8100`) | **Python 3.12**, **FastAPI**, **Pydantic v2**, **ReportLab** | Deklarative Design-Regel-Engine (`R-01` bis `R-07`, WCAG 2.2 AA / BITV 2.0, ISO 12647 `300 DPI`, Schusterjungen/Hurenkinder), Multi-Algorithmus-Löser (**Naive Greedy**, **Beam Search `k=4`**, **Simulated Annealing `160` Iterationen**), 3-Stufen-**KI-Agenten-Pipeline** mit deterministischem **PII-Guard**, **IDML-XML** / **DTP-JSON** / **DIN-A4-PDF**-Export |
| **Persistenz** (`db/migrations/001_init.sql`, `:55436`) | **PostgreSQL 16** | `documents` (mit `version` für Optimistic Locking), `solver_runs`, `agent_plans` (nur PII-bereinigte Prompts), `oidc_auth_codes` (atomarer Anti-Replay-Verbrauch), `audit_events` + vollständige FK-/Suchindizes |
| **DevOps & Qualität** | **Docker Compose**, **Nginx**, **GitHub Actions CI**, **Playwright**, **Axe WCAG 2.2 AA**, `designlang` | Reproduzierbarer 4-Container-Start, automatische CI-Gates für Python (`pytest`, `ruff`, `mypy --strict`), NestJS (`tsc`, `vitest` E2E gegen PostgreSQL 16 + FastAPI) und Angular 19 |

---

## Schnellstart

### Option A — Docker Compose (Alle 4 Dienste)
```bash
docker compose up --build
# Frontend + Reverse Proxy: http://127.0.0.1:4200
# NestJS Gateway + OIDC:    http://127.0.0.1:4100/.well-known/openid-configuration
# FastAPI OpenAPI Docs:     http://127.0.0.1:8100/docs
```

### Option B — Lokale Entwicklung
1. **PostgreSQL 16** starten und `db/migrations/001_init.sql` anwenden.
2. **FastAPI Solver (`:8100`)**:
   ```bash
   cd services/solver
   python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
   .venv/Scripts/uvicorn app.main:app --host 127.0.0.1 --port 8100
   ```
3. **NestJS Gateway (`:4100`)**:
   ```bash
   cd services/gateway
   npm ci && npm run build
   DATABASE_URL="postgresql://regelsatz@127.0.0.1:55436/regelsatz_studio" SOLVER_URL="http://127.0.0.1:8100" npm start
   ```
4. **Angular 19 Studio (`:4200`)**:
   ```bash
   cd apps/web
   npm ci && npx ng serve --host 127.0.0.1 --port 4200 --proxy-config proxy.conf.json
   ```

---

## Verifizierte Qualitätssicherung & Nachweise

| Prüfbereich | Werkzeuge | Verifiziertes Ergebnis |
|---|---|---|
| **FastAPI DTP Solver & Exporters** | `pytest`, `ruff`, `mypy --strict` | `7/7` Tests bestanden (inkl. Determinismus, Leere-Blöcke-Edge-Case, XML-Injection-Escaping, `%PDF-1.`-Signatur, PII-Redaktion, Custom-Prompt-Synthese), `0` Ruff-Fehler, `0` Mypy-Fehler |
| **NestJS Gateway + PG16 + OIDC** | `tsc --noEmit`, `vitest` + `supertest` | `5/5` Live-E2E-Suites bestanden: PKCE `S256`, Anti-Replay (`400`), JWT-Signatur (`401`), RBAC (`403`), Optimistic Locking (`409`), PII-Zero-Leak in PostgreSQL, Rate-Limit (`429 + Retry-After`) |
| **Full-Stack Browser E2E QA** | Playwright gegen `:4200 → :4100 → :8100 + PG16` | `37` Live-API-Aufrufe, alle `11` Bausteine, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), `Behörde`-Auto-Repair (`4 → 0` Verstöße, `98/100`), IDML/JSON/PDF-Downloads, `0` Konsolen-/HTTP-Fehler, `0` Idle-Polling |
| **UI-Lock, Barrierefreiheit & Anti-Slop** | `@axe-core/playwright`, `designlang` | `0` WCAG 2.2 AA Verstöße (`4/4` States), `0` Overflow auf `6` Viewports (`1440px` bis `390px`), `slop = 0` (`distinct`), `verify-ui = pass`, `0` Diff auf gesperrten CSS/DESIGN-Dateien (`ui-regelsatz-locked`) |

---

## Design-Lock-Vertrag (`ui-regelsatz-locked`)
Die visuelle Spezifikation ist in [`DESIGN.md`](./DESIGN.md) und [`AGENTS.md`](./AGENTS.md) verbindlich dokumentiert und gegen unbeabsichtigte Abweichungen über [`visual-tests/verify-regelsatz-ui.mjs`](./visual-tests/verify-regelsatz-ui.mjs) abgesichert.
