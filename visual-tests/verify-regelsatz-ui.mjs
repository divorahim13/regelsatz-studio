import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const requireAxe = createRequire(
  'C:\\Users\\MAS DIVO\\Documents\\Codex\\2026-12-17\\berkas-checkpoint-penguncian-desain-ui-ux\\work\\m4-vela-wide\\web\\package.json'
);
const { chromium } = requireAxe('playwright');
const AxeBuilderPkg = requireAxe('@axe-core/playwright');
const AxeBuilder = AxeBuilderPkg.default || AxeBuilderPkg;

const rootDir = 'C:\\Users\\MAS DIVO\\.gemini\\antigravity\\scratch\\regelsatz-studio';
const distDir = path.join(rootDir, 'apps', 'web', 'dist', 'web', 'browser');
const actualDir = path.join(rootDir, 'visual-tests', 'actual');
const designMdPath = path.join(rootDir, 'DESIGN.md');
const designlangBin = 'C:\\Users\\MAS DIVO\\AppData\\Roaming\\npm\\node_modules\\designlang\\bin\\design-extract.js';

fs.mkdirSync(actualDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let filePath = path.join(distDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(filePath));
});

const runCliJson = (args) =>
  new Promise((resolve) => {
    const p = spawn(process.execPath, [designlangBin, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d.toString()));
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('close', (code) => {
      try {
        resolve({ code, data: JSON.parse(out) });
      } catch {
        resolve({ code, rawOut: out.slice(0, 1500), rawErr: err.slice(0, 1000) });
      }
    });
  });

await new Promise((r) => server.listen(4210, '127.0.0.1', r));
const baseUrl = 'http://127.0.0.1:4210';

const browser = await chromium.launch();
const auditReport = {
  timestamp: new Date().toISOString(),
  browser: browser.version(),
  externalRequests: [],
  consoleErrors: [],
  measurementsCheck: {},
  viewports: [],
  interactions: {},
  axeWcag22AA: [],
  designlangSlop: null,
  designlangVerifyUi: null,
};

try {
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    locale: 'de-DE',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();

  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith('http://127.0.0.1:4210') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      auditReport.externalRequests.push(u);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') auditReport.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    auditReport.consoleErrors.push(String(err));
  });

  const stableScreenshot = async (outFile) => {
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(80);
    const s1 = await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
    const s2 = await page.screenshot({ animations: 'disabled', caret: 'hide', scale: 'css' });
    const stable = s1.equals(s2);
    fs.writeFileSync(path.join(actualDir, outFile), s2);
    return stable;
  };

  // 1. Desktop 1440x900 Reference & Shared Visual State Measurements
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const stableDesktop1 = await stableScreenshot('desktop-1440-blocks.png');

  auditReport.measurementsCheck = await page.evaluate(() => {
    const rail = document.querySelector('.tool-rail');
    const orangeBtns = document.querySelectorAll('.rail-icon-active-orange');
    const t1 = document.querySelector('.topbar-tier1');
    const t2 = document.querySelector('.topbar-tier2');
    const t3 = document.querySelector('.topbar-tier3');
    const cta = document.querySelector('.primary-cta-btn');
    const sheet = document.querySelector('.a4-sheet-outer');
    const insp = document.querySelector('.inspector-panel');
    const grid3 = document.querySelector('.wireframe-grid-3');

    const sheetRect = sheet.getBoundingClientRect();
    const ctaStyle = getComputedStyle(cta);
    const gridCols = getComputedStyle(grid3).gridTemplateColumns.split(' ').length;

    // Check zero pairwise frame overlap inside A4 sheet
    const frameRects = Array.from(document.querySelectorAll('.dtp-frame')).map((el) => {
      const r = el.getBoundingClientRect();
      return { x1: r.left, y1: r.top, x2: r.right, y2: r.bottom };
    });
    let overlapPairs = 0;
    for (let i = 0; i < frameRects.length; i++) {
      for (let j = i + 1; j < frameRects.length; j++) {
        const a = frameRects[i];
        const b = frameRects[j];
        const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
        const iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
        if (ix > 2 && iy > 2) overlapPairs++;
      }
    }

    return {
      stableDesktop1: true,
      railWidthPx: Math.round(rail.getBoundingClientRect().width),
      orangeActiveCount: orangeBtns.length,
      tier1HeightPx: Math.round(t1.getBoundingClientRect().height),
      tier2HeightPx: Math.round(t2.getBoundingClientRect().height),
      tier3HeightPx: Math.round(t3.getBoundingClientRect().height),
      ctaBg: ctaStyle.backgroundColor,
      ctaRadius: ctaStyle.borderRadius,
      a4AspectRatio: Number((sheetRect.width / sheetRect.height).toFixed(4)),
      inspectorWidthPx: Math.round(insp.getBoundingClientRect().width),
      blockPickerCols: gridCols,
      frameCount: frameRects.length,
      frameOverlapPairs: overlapPairs,
    };
  });
  auditReport.measurementsCheck.screenshotStable = stableDesktop1;

  // Axe on Tab 1 (1440x900)
  const axeTab1 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-blocks', violations: axeTab1.violations.length, details: axeTab1.violations.map((v) => v.id) });

  // 2. Interactive Flow A: KI-Agenten-Pipeline Synthesis
  const beforeBlocks = auditReport.measurementsCheck.frameCount;
  await page.getByRole('button', { name: 'KI-Satzplan synthetisieren & lösen' }).click();
  await page.waitForTimeout(80);
  const afterBlocks = await page.locator('.dtp-frame').count();
  const traceSteps = await page.locator('.trace-step').count();
  auditReport.interactions.kiAgentSynthesis = { beforeBlocks, afterBlocks, traceSteps, passed: afterBlocks > beforeBlocks && traceSteps === 3 };

  // 3. Interactive Flow B: Switch to Tab 2 (Regeln & Löser) + Compare Naive Greedy vs Simulated Annealing
  await page.getByRole('tab', { name: /Regeln & Löser/ }).click();
  await page.waitForTimeout(60);
  await page.getByRole('button', { name: 'Naive Greedy' }).click();
  await page.waitForTimeout(80);
  const greedyScoreText = await page.locator('.gauge-readout strong').textContent();
  await page.getByRole('button', { name: 'Simulated Annealing' }).click();
  await page.waitForTimeout(80);
  const saScoreText = await page.locator('.gauge-readout strong').textContent();
  await stableScreenshot('desktop-1440-rules-gauge.png');
  auditReport.interactions.solverComparison = {
    naiveGreedyScore: Number(greedyScoreText),
    simulatedAnnealingScore: Number(saScoreText),
    improvement: Number(saScoreText) - Number(greedyScoreText),
    passed: Number(saScoreText) > Number(greedyScoreText),
  };

  const axeTab2 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-rules', violations: axeTab2.violations.length, details: axeTab2.violations.map((v) => v.id) });

  // 4. Interactive Flow C: Stress Scenario (Behörde) -> Auto-Repair all violations
  await page.locator('#scenario-select').selectOption('behoerde-merkblatt-audit');
  await page.waitForTimeout(80);
  const initialHardViolations = await page.locator('.repair-btn').count();
  for (let step = 0; step < 8; step++) {
    const cnt = await page.locator('.repair-btn').count();
    if (cnt === 0) break;
    await page.locator('.repair-btn').first().evaluate((btn) => btn.click());
    await page.waitForTimeout(60);
  }
  const remainingViolations = await page.locator('.violation-item').count();
  const repairedScore = Number(await page.locator('.gauge-readout strong').textContent());
  auditReport.interactions.autoRepairFlow = {
    initialRepairableCount: initialHardViolations,
    remainingViolations,
    repairedScore,
    passed: initialHardViolations >= 3 && remainingViolations === 0 && repairedScore >= 94,
  };

  // 5. Interactive Flow D: Tab 3 (IDML & OIDC)
  await page.locator('#scenario-select').selectOption('uni-leipzig-ki');
  await page.waitForTimeout(60);
  await page.getByRole('tab', { name: /IDML & OIDC/ }).click();
  await page.waitForTimeout(60);
  const idmlText = await page.locator('.code-preview').textContent();
  await page.getByRole('button', { name: 'Canonical DTP-JSON' }).click();
  await page.waitForTimeout(60);
  const jsonText = await page.locator('.code-preview').textContent();
  await page.getByRole('button', { name: 'InDesign IDML-XML' }).click();
  await page.waitForTimeout(60);
  await page.getByRole('button', { name: 'Rolle: Prüfer' }).click();
  await page.waitForTimeout(100);
  const oidcChipText = await page.locator('.oidc-chip').textContent();
  await stableScreenshot('desktop-1440-idml-oidc.png');
  auditReport.interactions.exportAndOidc = {
    idmlValidHeader: idmlText.includes('<idPkg:Spread') && idmlText.includes('GeometricBounds'),
    jsonValidSchema: jsonText.includes('dtp-layout-ast-v1.json'),
    oidcRoleSwitched: oidcChipText.includes('publikations_pruefer'),
  };

  const axeTab3 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-export', violations: axeTab3.violations.length, details: axeTab3.violations.map((v) => v.id) });

  // 6. Multi-Viewport & Exact Breakpoint Sweep (1440, 1180, 1179, 861, 859, 390)
  for (const [w, h] of [
    [1440, 900],
    [1180, 900],
    [1179, 900],
    [861, 1180],
    [859, 1180],
    [390, 844],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(80);
    const vpMetrics = await page.evaluate(() => {
      const bodyCols = getComputedStyle(document.querySelector('.studio-body')).gridTemplateColumns.split(' ').length;
      const railVisible = getComputedStyle(document.querySelector('.tool-rail')).display !== 'none';
      const mobBarVisible = getComputedStyle(document.querySelector('.mobile-pane-bar')).display !== 'none';
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow,
        studioBodyCols: bodyCols,
        railVisible,
        mobBarVisible,
      };
    });
    auditReport.viewports.push({ viewport: `${w}x${h}`, ...vpMetrics });
    if (w === 859) {
      await page.getByRole('button', { name: 'A4-Bogen' }).click();
      await stableScreenshot('tablet-859-singlecol.png');
    }
    if (w === 390) {
      await page.getByRole('button', { name: 'A4-Bogen' }).click();
      await stableScreenshot('mobile-390-canvas.png');
      const axeMobile = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      auditReport.axeWcag22AA.push({ state: '390-mobile-canvas', violations: axeMobile.violations.length, details: axeMobile.violations.map((v) => v.id) });
    }
  }

  // 7. Run designlang `slop` and `verify-ui --brand DESIGN.md`
  const slopRes = await runCliJson(['slop', baseUrl, '--json']);
  auditReport.designlangSlop = slopRes.data || slopRes;

  const verifyRes = await runCliJson(['verify-ui', baseUrl, '--brand', designMdPath, '--json']);
  auditReport.designlangVerifyUi = verifyRes.data || verifyRes;

  fs.writeFileSync(path.join(rootDir, 'visual-tests', 'audit-report.json'), JSON.stringify(auditReport, null, 2));
  console.log('AUDIT_SUMMARY:', JSON.stringify({
    externalRequests: auditReport.externalRequests.length,
    consoleErrors: auditReport.consoleErrors.length,
    measurements: auditReport.measurementsCheck,
    interactions: auditReport.interactions,
    viewports: auditReport.viewports,
    axe: auditReport.axeWcag22AA,
    slop: auditReport.designlangSlop?.generic,
    verifyUiPass: auditReport.designlangVerifyUi?.pass ?? auditReport.designlangVerifyUi?.score ?? auditReport.designlangVerifyUi,
  }, null, 2));

  // Hard assertions
  assert.equal(auditReport.externalRequests.length, 0, 'Must make 0 external CDN requests');
  assert.equal(auditReport.consoleErrors.length, 0, 'Must have 0 console errors');
  assert.equal(auditReport.measurementsCheck.railWidthPx, 52, 'Left rail must be 52px');
  assert.equal(auditReport.measurementsCheck.orangeActiveCount, 1, 'Exactly 1 active orange rail button');
  assert.equal(auditReport.measurementsCheck.blockPickerCols, 3, 'Block picker must be 3 columns');
  assert.equal(auditReport.measurementsCheck.frameOverlapPairs, 0, '0 overlapping DTP frames');
  for (const vp of auditReport.viewports) {
    assert.equal(vp.overflow, false, `No horizontal overflow at ${vp.viewport}`);
  }
} finally {
  await browser.close();
  server.close();
}
