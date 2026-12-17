import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const requirePw = createRequire(
  'C:\\Users\\MAS DIVO\\Documents\\Codex\\2026-12-17\\berkas-checkpoint-penguncian-desain-ui-ux\\work\\m4-vela-wide\\web\\package.json'
);
const { chromium } = requirePw('playwright');

const outDir = path.join('C:\\Users\\MAS DIVO\\.gemini\\antigravity\\scratch\\regelsatz-studio', 'visual-tests', 'section-audit');
fs.mkdirSync(outDir, { recursive: true });

const liveUrl = 'http://127.0.0.1:4200';
const findings = [];
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();

  const consoleErrs = [];
  const failedReqs = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  page.on('pageerror', (e) => consoleErrs.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) failedReqs.push(`${r.request().method()} ${r.url()} -> ${r.status()}`); });

  // 01. Initial 1440x900
  await page.goto(liveUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, '01_initial_1440x900.png') });

  // Measure geometry checks at 1440 & 1280x720
  const m1440 = await page.evaluate(() => {
    const t3 = document.querySelector('.tier3-ribbon');
    const lastBtn = t3?.querySelector('.fmt-icon-btn:last-of-type');
    const paper = document.querySelector('.doc-paper');
    const hero = document.querySelector('.paper-hero-banner');
    const railUpper = document.querySelector('.rail-upper')?.getBoundingClientRect();
    const railLower = document.querySelector('.rail-lower')?.getBoundingClientRect();
    return {
      t3Right: t3?.getBoundingClientRect().right,
      lastT3BtnRight: lastBtn?.getBoundingClientRect().right,
      t3Clipped: (lastBtn?.getBoundingClientRect().right ?? 0) > (t3?.getBoundingClientRect().right ?? 0),
      paperTop: paper?.getBoundingClientRect().top,
      t3Bottom: t3?.getBoundingClientRect().bottom,
      heroTop: hero?.getBoundingClientRect().top,
      heroHeight: hero?.getBoundingClientRect().height,
      railOverlap: railUpper && railLower ? railUpper.bottom > railLower.top : false,
    };
  });
  findings.push({ viewport: '1440x900', ...m1440 });

  // 02. Laptop 1280x720 (real Windows scaled laptop screen!)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outDir, '02_laptop_1280x720.png') });
  const m1280 = await page.evaluate(() => {
    const t3 = document.querySelector('.tier3-ribbon');
    const lastBtn = t3?.querySelector('.fmt-icon-btn:last-of-type');
    const railUpper = document.querySelector('.rail-upper')?.getBoundingClientRect();
    const railLower = document.querySelector('.rail-lower')?.getBoundingClientRect();
    return {
      t3Right: t3?.getBoundingClientRect().right,
      lastT3BtnRight: lastBtn?.getBoundingClientRect().right,
      t3Clipped: (lastBtn?.getBoundingClientRect().right ?? 0) > (t3?.getBoundingClientRect().right ?? 0),
      railUpperBottom: railUpper?.bottom,
      railLowerTop: railLower?.top,
      railOverlap: railUpper && railLower ? railUpper.bottom > railLower.top : false,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  findings.push({ viewport: '1280x720', ...m1280 });

  // Back to 1440x900 for deep section walk
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(150);

  // 03. Scrolled paper bottom
  await page.evaluate(() => { document.querySelector('.pasteboard-area').scrollTop = 700; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '03_paper_scrolled_bottom.png') });
  await page.evaluate(() => { document.querySelector('.pasteboard-area').scrollTop = 0; });

  // 04. Tier 3 dropdown open + bullet list + bold/italic
  await page.locator('#fmt-style-select').click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, '04_tier3_dropdown_open.png') });
  await page.getByRole('option', { name: 'Normzitat', exact: true }).click();
  await page.getByRole('button', { name: 'Aufzählungsliste', exact: true }).click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, '05_tier3_normzitat_and_bullets.png') });
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(150);

  // 06. 12-Spalten DTP guides + 4pt Baseline Grid ON
  await page.getByRole('button', { name: '12-Spalten-Satzraster Vorschau umschalten' }).click();
  await page.getByRole('button', { name: 'Grundlinienraster umschalten' }).click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '06_dtp_guides_and_baseline.png') });
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(150);

  // 07. Inserted diverse tiles (Abbildung, Titel, Spalten, Tabelle, IDML/Code)
  const tiles = page.locator('.tiles-grid-11 .tile-item');
  for (const idx of [3, 1, 6, 7, 10]) {
    await tiles.nth(idx).click();
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => { document.querySelector('.pasteboard-area').scrollTop = 420; });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '07_inserted_tiles_canvas.png') });
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(150);

  // 08. Tab 2 Solver (Annealing) + Satzrand slider changed to 22mm
  await page.getByRole('tab', { name: /Konfigurationen/ }).click();
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '08_tab2_solver_hochschule.png') });

  // 09. Behörde stress scenario BEFORE Auto-Repair
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, '09_modal_ctrlk_search.png') });
  await page.locator('.modal-row', { hasText: 'Behörde' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '10_behoerde_before_repair.png') });

  // 11. Behörde AFTER full Auto-Repair
  for (let s = 0; s < 8; s++) {
    const btns = page.locator('.autofix-btn');
    if ((await btns.count()) === 0) break;
    await btns.first().click();
    await page.waitForTimeout(150);
  }
  await page.screenshot({ path: path.join(outDir, '11_behoerde_after_repair.png') });

  // 12. Verband Factsheet
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(100);
  await page.locator('.modal-row', { hasText: 'Verband' }).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('.pasteboard-area').scrollTop = 420; });
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(outDir, '12_verband_factsheet.png') });

  // 13. KI-Pipeline + custom prompt + AAA
  await page.getByRole('button', { name: 'KI-Pipeline', exact: true }).click();
  await page.waitForTimeout(100);
  await page.locator('#ki-prompt-box').fill('Füge eine zweispaltige Checkliste für Druckerei hinzu');
  await page.getByRole('button', { name: 'KI-Satzplan synthetisieren' }).click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(outDir, '13_ki_pipeline_result.png') });

  // 14. IDML & OIDC + Prüfer RBAC + Calendar Versions Modal
  await page.getByRole('button', { name: 'IDML & OIDC', exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Prüfer', exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '14_idml_oidc_pruefer.png') });

  await page.getByRole('button', { name: 'Versionen und Prüfprotokoll öffnen' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, '15_modal_versions_pg16.png') });
  await page.keyboard.press('Escape');

  // 16. Tablet 1024x768 & Mobile 390x844
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '16_tablet_1024x768.png') });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(outDir, '17_mobile_390x844.png') });

  console.log('SECTION_AUDIT_METRICS:', JSON.stringify({ findings, consoleErrs, failedReqs }, null, 2));
} finally {
  await browser.close();
}
