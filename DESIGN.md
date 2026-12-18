---
site: "RegelSatz Studio"
url: "http://127.0.0.1:4200"
generated_at: "2026-12-18T01:44:00.000Z"
generator: "designlang@13.4.1 + verified-reference-contract-v1.1"
intent: app
material: flat
tokens:
  colors:
    primary: "#1f62d1"
    accent: "#f0640a"
    background: "#eef0f4"
    surface: "#ffffff"
    panel: "#eceef2"
    tier1: "#dfe2e9"
    tier2: "#eceef3"
    tier3: "#f3f4f7"
    foreground: "#1a1d24"
    muted: "#666e7e"
    border: "#d6dae2"
    tile_border: "#c8ced8"
    success: "#15803d"
    warning: "#b45309"
    danger: "#b91c1c"
  typography:
    sans: "Inter"
    serif: "Georgia"
    mono: "Cascadia Mono"
    base: 13
  spacing:
    base: 4
    scale: "[4, 6, 8, 10, 12, 14, 16, 22, 32, 56]"
  radii:
    xs: 4
    sm: 6
    md: 10
    full: 999
---

# RegelSatz Studio — Locked Design Contract (`DESIGN.md` v1.1)

## 1. Provenance & Reference Partition (1:1 Full-Res 2400px Grounding)

Every visual token and spatial decision in **RegelSatz Studio** traces to a single authoritative reference per region (zero ungrounded decoration, zero AI slop):

1. **Primary Workspace Shell, Collinear Rail/Top Bars, Flush Editorial Paper & 11-Tile Editor (`ACUAN UTAMA SHELL`):**
   - **Source:** Willy Leal — *Document Builder para CRM • B2B • SaaS* (`https://dribbble.com/shots/26062983-Document-Builder-para-CRM-B2B-SaaS`, full-resolution `2400×1350` & `2048×1152` slides saved in `references/slide1_full_2400.png`, `references/slide2_closeup.png`, and `references/slide3_panel_zoom.png`).
   - **Adopted 1:1 structural invariants:**
     - **`64px` pure-white (`#ffffff`) left navigation rail**: Top 5 icons sit inside architectural bordered cells (`56px`, `54px`, `52px`, `52px`, `52px` with `1px solid #e9ecf1` bottom rules) whose first three horizontal borders run **collinearly** into Tier 1, Tier 2, and Tier 3 bottom borders; Position #3 is a **`40×40px` solid orange circle (`border-radius: 50%`, `#f0640a`)** with white coin/seal glyph; followed by 5 un-bordered icons + 2 bottom utility icons (`?` speech-bubble and `⚙` gear) = 12 icons total.
     - **Three-tier top chrome + Architectural T-Junction below Tier 2:**
       1. `56px` Full-Width Silver-Slate App Header (`#dfe2e9`, `1px solid #d6dae2` bottom rule): `< Publikationsauftrag` breadcrumb left, centered `380px` full-pill search (`#e9ecf1` with `#d7dbe4` `Ctrl + K` capsule), 5 monochrome utility icons + `30×30px` circular portrait photo avatar right.
       2. `54px` Full-Width Document Bar (`#eceef3`, `1px solid #d6dae2`): Page icon + bold document title left; eye preview toggle, scenario switcher, solid blue primary CTA (`#1f62d1`, `36px` height, `6px` radius), and `✕` reset button right.
       3. **T-Junction Split below Tier 2:** On the left, the `52px` Borderless Formatting Ribbon (`#f3f4f7`) spans *only* above the document canvas (`[+ ↺ ↻ | Titel ⌄ | Schriftart ⌄ | 14 ⌄ | droplet A̲ B I U align×4 list×2 link </>]`), while on the right, the **`336px` `Dokument-Editor` panel (`#eceef2`)** rises directly up to Tier 2's bottom border.
     - **Smooth Matte Pasteboard (`#eef0f4`, zero polka-dots) + Unclipped White Paper (`#ffffff`, `max-width: 756px`, `54px` side padding, `32px` top margin):** Sits with a clear `18px` (`12px` on `720p` laptops) matte pasteboard gap beneath Tier 3's bottom border so the top paper edge and DTP bleed badge are never clipped, containing an uncropped wide (`2.46:1`, `1616×658`) photorealistic editorial hero banner (`/hero-editorial.jpg`), bold `35px` Georgia Serif headline, crisp `14px` body lead paragraph, and the signature `Hier ablegen` soft-blue horizontal drop line + pill + floating drag-preview mini-card (`78×90px`) with white gloved grabbing hand & solid blue `+` badge.
     - **Right `336px` `Dokument-Editor` (`#eceef2`):** Exact **2 full-half underline tabs** (`✎ Optionen` | `⚙ Konfigurationen`), subtitle `Auswählen und einfügen`, and **exact `3×3 + 2` = 11 wireframe rounded-rectangle tiles** (`Variablen`, `Titel`, `Absatz`, `Abbildung`, `Kopfzeile`, `Fußzeile`, `Spalten`, `Tabelle`, `Kennzahlen`, `Trennlinie`, `IDML / Code`) with captions outside & below each tile (leaving slot 12 intentionally blank). All DTP Solver / Score Gauge / Convergence / KI-Agenten-Pipeline / IDML-XML / OIDC PKCE tools reside cleanly in Tab 2 (`Konfigurationen`).

2. **Surface Material, Hairline Rules & Swiss Typographic Discipline (`ACUAN UTAMA TOKEN`):**
   - **Source:** Obys — *Design Education Series®* (`https://des.obys.agency`, Awwwards SOTD 7.59 + Developer Award 7.58, extracted via `designlang@13.4.1`, saved in `references/ref-tokens-des-obys.png`).
   - **Adopted invariants:** Flat material, high-contrast editorial ink (`#1a1d24`, `>16:1` AAA on `#ffffff`), `1px` crisp structural hairlines, restrained `6–10px` radii, and toggleable canonical **12-column DIN A4 page grid**.

3. **Heuristic Score Gauge & Rule-Audit Row Anatomy (`SUB-ACUAN PANEL SKOR` — Tab 2 `Konfigurationen`):**
   - **Source:** Fikri Studio — *Bloggo Scoring UI* (`https://dribbble.com/shots/27023994-Bloggo-Article-Detail-with-Scoring-for-SaaS-Blog-AI-Platform`).
   - **Adopted invariants:** Semi-circular `0–100` compliance score arc, signed delta readout gegenüber `Naive Greedy`, convergence sparkline, and tabular rule-violation counters.

---

## 2. Color System & Contrast Guarantees (WCAG 2.2 AA/AAA)

| Token | Hex | Role | Contrast vs Surface |
|---|---|---|---|
| `--rs-rail-bg` | `#ffffff` | Left `64px` vertical icon rail | — |
| `--rs-tier1-bg` | `#dfe2e9` | Full-width `56px` global header bar | — |
| `--rs-tier2-bg` | `#eceef3` | Full-width `54px` document action bar | — |
| `--rs-tier3-bg` | `#f3f4f7` | Left-column `52px` editorial formatting toolbar | — |
| `--rs-panel-bg` | `#eceef2` | Right `336px` `Dokument-Editor` panel | — |
| `--rs-canvas-bg` | `#eef0f4` | Smooth matte center pasteboard (no dot pattern) | — |
| `--rs-paper-bg` | `#ffffff` | Flush centered editorial DIN A4 document sheet | — |
| `--rs-ink-primary` | `#1a1d24` | Primary UI & editorial ink | `16.9:1` (AAA) on `#ffffff` |
| `--rs-ink-secondary` | `#4a5160` | Secondary labels & toolbar glyphs | `7.9:1` (AAA) on `#ffffff` |
| `--rs-ink-muted` | `#666e7e` | Muted captions & metadata | `5.1:1` (AA) on `#ffffff` |
| `--rs-border-hairline` | `#d6dae2` | `1px` structural bar & T-junction dividers | — |
| `--rs-border-tile` | `#c8ced8` | `1.15px` wireframe tile outlines on `#eceef2` | — |
| `--rs-primary` | `#1f62d1` | Bespoke studio blue (`Dokument prüfen`, active tab bar, `+` badge) | `5.65:1` (AA) with `#ffffff` |
| `--rs-rail-orange` | `#f0640a` | Single active `40×40px` solid orange circle on left rail (#3) | Focal icon container |
| `--rs-status-pass` | `#15803d` | Passed design rule | `5.02:1` (AA) |
| `--rs-status-warn` | `#b45309` | Soft heuristic penalty | `5.02:1` (AA) |
| `--rs-status-fail` | `#b91c1c` | Hard design-rule violation | `6.47:1` (AA) |

---

## 3. Typography Scale

- **UI & Editorial Body Sans (`--rs-font-sans`):** Self-hosted `'Inter'` (`400`, `500`, `600`, `700` `.woff2` — zero external CDN requests), `tabular-nums` on all numeric/metric readouts.
- **Editorial Paper Headline Serif (`--rs-font-serif`):** `'Georgia', 'Times New Roman', serif` (`35px` bold `-0.025em` tracking on desktop sheet, matching `"Good Pratices for Better Rider"`).
- **Technical Monospace (`--rs-font-mono`):** `'Cascadia Mono', 'Consolas', monospace` (`mm`/`pt` coordinates, IDML-XML, Canonical DTP-JSON, OIDC PKCE claims).

---

## 4. Spatial & Responsive Architecture

- **Desktop (`≥ 1180px`):** Outer grid `64px minmax(0, 1fr)`; below Tier 2, `.editor-split` uses `minmax(0, 1fr) 336px` (`100dvh`), zero horizontal overflow.
- **Compact Laptop / Landscape Tablet (`860px – 1179px`):** Outer grid `56px minmax(0, 1fr)`; `.editor-split` uses `minmax(0, 1fr) 304px`.
- **Portrait Tablet & Mobile (`< 860px` down to `390px`):** Left rail collapses cleanly into hamburger/modal trigger; mobile switcher (`Dokument (A4)` | `Bausteine` | `Regeln & Export`) gives full-width zero-overflow (`scrollWidth <= innerWidth`) access to every pane.

---

## 5. Strict Anti-Slop Guardrails (`designlang slop === 0`)

- **NO** stock Tailwind primary hexes (`#2563eb`, `#3b82f6`, `#6366f1`, `#8b5cf6`) or indigo/purple gradients.
- **NO** `border-left: 3px/4px` callout stripes (`left-border-accent` anti-pattern); use uniform `1px` structural borders.
- **NO** polka-dot pasteboard noise, glassmorphism, neon glow, or invented 12th block tile.
