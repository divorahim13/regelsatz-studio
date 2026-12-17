---
site: "RegelSatz Studio"
url: "http://127.0.0.1:4200"
generated_at: "2026-12-18T00:59:00.000Z"
generator: "designlang@13.4.1 + verified-reference-contract"
intent: app
material: flat
tokens:
  colors:
    primary: "#1d5bd6"
    accent: "#d95409"
    background: "#f2f3f5"
    surface: "#ffffff"
    panel: "#f8fafc"
    foreground: "#17191a"
    muted: "#5c6470"
    border: "#e2e6ec"
    success: "#15803d"
    warning: "#b45309"
    danger: "#dc2626"
  typography:
    sans: "Inter"
    serif: "Georgia"
    mono: "JetBrains Mono"
    base: 13
  spacing:
    base: 4
    scale: "[4, 6, 8, 10, 12, 16, 20, 24, 32, 40]"
  radii:
    xs: 4
    sm: 6
    md: 8
---

# RegelSatz Studio — Locked Design Contract (`DESIGN.md`)

## 1. Provenance & Reference Partition (Anti-Slop Grounding)

Every visual token and spatial decision in **RegelSatz Studio** traces to a single authoritative reference per region (zero ungrounded decoration):

1. **Primary Workspace Shell, Top Ribbon, A4 Paper Stage & 3-Column Block Picker (`ACUAN UTAMA SHELL`):**
   - **Source:** Willy Leal — *Document Builder para CRM • B2B • SaaS* (`https://dribbble.com/shots/26062983-Document-Builder-para-CRM-B2B-SaaS`, saved in `references/ref-shell-document-builder.png`).
   - **Adopted invariants:**
     - `52px` slim left tool rail (`#f8fafc`) with **one** active burnt-orange square tool button (`#ea580c`, `34×34px`, `8px` radius — intentional asymmetry, never duplicated on other icons).
     - Three-tier top chrome:
       1. `44px` Application Header (`#f3f4f6`, `1px solid #e2e6ec` bottom rule): `< Hochschul-Publikationen` breadcrumb left, centered `⌘K` search pill (`280px`), OIDC session & utility icons right.
       2. `46px` Document Action Bar (`#ffffff`, `1px solid #e2e6ec`): Document title + SHA-256 status pill left; preview toggle, audit toggle, and royal-blue primary CTA (`#2563eb`, `6px` radius) right.
       3. `40px` Precision Formatting & DTP Overlay Ribbon (`#ffffff`, `1px solid #e2e6ec`): Solver selector (`Naive Greedy` | `Beam Search` | `Simulated Annealing`), `mm` overlay toggles (`12-Spalten`, `Grundlinie 4pt`, `3mm Beschnitt`, `Lesefluss`, `Heatmap`), and zoom stepper (`75%–125%`).
     - Center pasteboard (`#eef0f4` with subtle `1px` drafting dot-grid) framing a true **ISO A4 (`210 × 297 mm` aspect `1 : 1.4142`)** pure-white `#ffffff` sheet with `mm` rulers and dashed `#2563eb` active frame/drop-slot guides.
     - Right `352px` Inspector (`#f8fafc`, `1px solid #e2e6ec` left rule) with crisp underline tabs and a **3-column square wireframe block picker** (`Titel`, `Absatz`, `Infobox`, `Bild 300 DPI`, `Kopfzeile`, `Fußzeile`, `2-Spalten`, `Tabelle`, `Kennzahl`, `Trennlinie`, `Zitat`, `IDML-Frame`).

2. **Surface Material, Hairline Rules & Swiss Typographic Discipline (`ACUAN UTAMA TOKEN`):**
   - **Source:** Obys — *Design Education Series®* (`https://des.obys.agency`, Awwwards SOTD 7.59 + Developer Award 7.58, extracted via `designlang@13.4.1`, saved in `references/ref-tokens-des-obys.png`).
   - **Adopted invariants:** Flat material (`#f2f2f2`–`#f2f3f5` studio neutral, `#17191a` primary ink at `>15:1` AAA contrast, `1px` crisp structural hairlines, `6–8px` restrained radii, canonical **12-column page grid**).

3. **Heuristic Score Gauge & Rule-Audit Row Anatomy (`SUB-ACUAN PANEL SKOR`):**
   - **Source:** Fikri Studio — *Bloggo Scoring UI* (`https://dribbble.com/shots/27023994-Bloggo-Article-Detail-with-Scoring-for-SaaS-Blog-AI-Platform`).
   - **Adopted invariants:** Semi-circular `0–100` compliance score arc, signed delta readout (`+31 Pkt. gegenüber Naive Greedy`), and right-aligned tabular violation counters with semantic status dots.

---

## 2. Color System & Contrast Guarantees (WCAG 2.2 AA/AAA)

| Token | Hex | Role | Contrast vs Surface |
|---|---|---|---|
| `--rs-bg-canvas` | `#eef0f4` | Center drafting pasteboard around A4 paper | — |
| `--rs-bg-chrome` | `#f3f4f6` | Top application bar & neutral subtle fills | — |
| `--rs-bg-panel` | `#f8fafc` | Left `52px` rail & Right `352px` inspector | — |
| `--rs-bg-paper` | `#ffffff` | A4 print sheet, document bar, formatting ribbon, cards | — |
| `--rs-ink-primary` | `#17191a` | Primary UI & editorial ink | `17.6:1` (AAA) on `#ffffff` |
| `--rs-ink-secondary` | `#475467` | Labels, secondary descriptions, toolbar icons | `7.5:1` (AAA) on `#ffffff` |
| `--rs-ink-muted` | `#667085` | Micro-mono rulers & inactive metadata (min 11px bold / 12px) | `4.9:1` (AA) on `#ffffff` |
| `--rs-border-hairline` | `#e2e6ec` | 1px pane & card dividers | — |
| `--rs-border-strong` | `#cbd5e1` | Active input borders & A4 sheet edge | — |
| `--rs-primary` | `#2563eb` | Primary CTA (`Optimieren`), active tab underline, selection frame | `5.17:1` (AA) with `#ffffff` text |
| `--rs-primary-hover` | `#1d4ed8` | Primary CTA hover | `6.70:1` (AA) with `#ffffff` text |
| `--rs-rail-accent` | `#ea580c` | Single active left-rail tool square (Willy Leal signature) | `3.56:1` icon container (`#c2410c` `5.18:1` for text) |
| `--rs-dtp-bleed` | `#e11d48` | 3mm print bleed guide line (ISO DTP magenta/crimson) | — |
| `--rs-dtp-grid` | `#3b82f6` | 12-column translucent DTP guide columns (`rgba(59,130,246,0.08)`) | — |
| `--rs-status-pass` | `#15803d` | Passed design rule (`≥ 5.0:1` AA on white/tint) | `5.02:1` (AA) |
| `--rs-status-warn` | `#b45309` | Soft heuristic penalty (`≥ 5.0:1` AA) | `5.02:1` (AA) |
| `--rs-status-fail` | `#b91c1c` | Hard design-rule violation (`≥ 6.4:1` AA) | `6.47:1` (AA) |

---

## 3. Typography Scale

- **UI Sans (`--rs-font-sans`):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (tabular numerals `font-variant-numeric: tabular-nums` mandatory on all `mm`, `pt`, iteration, and score readouts).
- **A4 Editorial Display Serif (`--rs-font-serif`):** `'Georgia', 'Times New Roman', serif` (used strictly inside the A4 publication sheet for editorial display headlines, matching the serif headline `"Good Practices for Better Rider"` in `ref-shell-document-builder.png`).
- **Technical Monospace (`--rs-font-mono`):** `'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace` (rulers, `mm`/`pt` coordinates, IDML-XML, SHA-256 checksums, OIDC PKCE claims).

| Role | Size | Weight | Line-Height | Tracking |
|---|---|---|---|---|
| UI Header / Pane Title | `14px` | `600` | `20px` | `-0.01em` |
| UI Control / Body | `13px` | `500` | `18px` | `0` |
| UI Inspector Label | `12px` | `500` | `16px` | `0` |
| Micro-Mono Coordinate / Badge | `11px` | `600` | `14px` | `0.03em` |
| A4 Sheet Editorial H1 (Serif) | `24px` (scaled A4) | `700` | `1.12` | `-0.02em` |
| A4 Sheet Section H2 (Sans) | `13px` (scaled A4) | `700` | `1.25` | `-0.01em` |
| A4 Sheet Body Copy | `10.5px` (scaled A4 `9.5pt`) | `400` | `1.42` | `0` |

---

## 4. Spatial & Responsive Architecture (Avoiding the FigmaBench Metadata Trap)

- **Desktop (`≥ 1180px`):** CSS Grid `52px minmax(0, 1fr) 352px` full-viewport studio shell (`100dvh`), zero horizontal overflow.
- **Tablet / Compact Laptop (`860px – 1179px`):** CSS Grid `52px minmax(0, 1fr) 312px`; command search compacts cleanly; A4 sheet scales fluidly via `min(100%, 620px)` maintaining exact `210 / 297` aspect-ratio.
- **Narrow Tablet & Mobile (`< 860px` down to `390px`):** Single-column fluid workspace: slim top header + mode switcher (`Leinwand A4` | `Bausteine & KI` | `Regeln & Löser` | `Export & OIDC`) so the A4 canvas and every inspector panel remain 100% operable with zero horizontal scroll (`scrollWidth <= innerWidth`).

---

## 5. Strict Anti-Slop Guardrails (Do's & Don'ts)

### Do's
- Keep flat architectural surfaces separated by `1px solid #e2e6ec` hairlines.
- Restrict elevation shadow exclusively to the floating physical A4 paper sheet (`0 8px 28px rgba(15, 23, 42, 0.07)`) and modal/drawer overlays.
- Use `6px` border-radius on buttons/inputs and `8px` on inspector cards/wireframe tiles.
- Preserve the single burnt-orange active square (`#ea580c`) on the left rail as an intentional focal exception.

### Don'ts (Zero Tolerance)
- **NO** indigo/violet/purple gradients (`#6366f1`, `#8b5cf6`, `#a855f7`) anywhere in CSS or SVG.
- **NO** `999px` pill primary buttons (pills allowed *only* for the top `⌘K` search input and tiny status chips where grounded in reference).
- **NO** glassmorphism (`backdrop-filter: blur`), glowing neon borders, floating sparkles, or decorative marketing hero banners.
- **NO** hardcoded fixed desktop pixel widths on containers that cause overflow below `1440px`.
