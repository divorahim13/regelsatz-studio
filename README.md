# RegelSatz Studio — Locked Frontend UI/UX (`ui-regelsatz-locked`)

**Automatisierte DTP-Regelmodellierung, Heuristische Layout-Löser & KI-Agenten-Pipeline für Hochschulen, Behörden und Verbände (DIN A4)**

Dieses Repository enthält das **gesperrte Angular-19-Frontend (`apps/web`)**, den verbindlichen Design-Vertrag (`DESIGN.md`), die Referenzmessungen (`references/measurements.json`) sowie die automatisierte Multi-Viewport-, Interaktions-, WCAG-2.2-AA- und Anti-Slop-Prüfsuite (`visual-tests/verify-regelsatz-ui.mjs`).

---

## 1. Architektur-Aufteilung (Frontend Locked · Backend Seam Ready)

- **`apps/web` (Angular 19 · Standalone Signals · Strict TypeScript · Self-Hosted Fonts):**
  Vollständig interaktives 3-Spalten-DTP-Studio mit:
  - Physischem **DIN-A4-Satzspiegel (`210 × 297 mm`)**, Millimeter-Linealen, `12-Spalten-Raster`, `4-pt-Grundlinienraster`, `3-mm-Beschnittzugabe`, Lesereihenfolge-Overlay und Regelverstoß-Markierung.
  - **3 deterministischen Layout-Lösern** im Direktvergleich: `Naive Greedy (Baseline)`, `Constrained Beam Search (k=4)` und `Simulated Annealing (160 Iterationen, Seed-stabil)` inkl. SVG-Konvergenzkurve.
  - **3-stufiger KI-Agenten-Pipeline** (`1 · Brief-Parser`, `2 · Regel- & Block-Synthese`, `3 · Kritik & Auto-Repair`) für deutsche Satzaufträge.
  - **Maschineller DTP-Ausgabe:** Adobe-InDesign-kompatibles **IDML-Spread-XML (`<idPkg:Spread>`)** in `pt`, kanonisches **DTP-Layout-AST-JSON** mit Prüfsumme sowie A4-Druck-/PDF-Ausgabe.
  - **OAuth 2.0 / OIDC (PKCE `S256`)** Sitzungs- und Rollenvorschau (`dtp_engineer`, `publikations_pruefer`).
- **Backend-Integrationsnahtstelle (`AGENTS.md`):**
  Nachgelagerte Implementierungen für **`services/gateway` (NestJS + Prisma + PostgreSQL + OIDC)** und **`services/solver` (FastAPI + SQLAlchemy + PostgreSQL)** binden ausschließlich `apps/web/src/app/core/services/studio-api.service.ts` gegen die Typverträge in `apps/web/src/app/core/contracts/dtp-api.contract.ts` an — **ohne Änderung der gesperrten UI/UX-Dateien**.

---

## 2. Lokale Ausführung & Verifikation

```bash
# Produktions-Build (Angular 19)
cd apps/web
npx ng build --configuration production

# Vollständige visuelle, strukturelle, WCAG-2.2-AA- & Anti-Slop-Prüfung
cd ../..
node visual-tests/verify-regelsatz-ui.mjs
```
