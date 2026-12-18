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
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  if (cleanUrl === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', offlineFallback: true }));
    return;
  }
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

  // 1. Desktop 1440x900 1:1 Reference Anatomy Check
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const stableDesktop1 = await stableScreenshot('desktop-1440-blocks.png');

  auditReport.measurementsCheck = await page.evaluate(() => {
    const rail = document.querySelector('.left-rail');
    const railCells = document.querySelectorAll('.rail-cell');
    const orangeCircle = document.querySelectorAll('.rail-orange-circle');
    const t1 = document.querySelector('.tier1-bar');
    const t2 = document.querySelector('.tier2-docbar');
    const t3 = document.querySelector('.tier3-ribbon');
    const rp = document.querySelector('.right-editor-panel');
    const paper = document.querySelector('.doc-paper');
    const tiles = document.querySelectorAll('.tile-item');
    const tabs = document.querySelectorAll('.rp-tab');
    const dragCard = document.querySelector('.floating-drag-card');
    const pasteboard = document.querySelector('.pasteboard-area');

    const t3Rect = t3.getBoundingClientRect();
    const rpRect = rp.getBoundingClientRect();
    const paperRect = paper.getBoundingClientRect();

    return {
      railWidthPx: Math.round(rail.getBoundingClientRect().width),
      railTopBorderedCells: railCells.length,
      orangeCircleCount: orangeCircle.length,
      orangeCircleRadius: getComputedStyle(orangeCircle[0]).borderRadius,
      tier1HeightPx: Math.round(t1.getBoundingClientRect().height),
      tier2HeightPx: Math.round(t2.getBoundingClientRect().height),
      tier3HeightPx: Math.round(t3Rect.height),
      rightPanelWidthPx: Math.round(rpRect.width),
      tJunctionAligned: Math.abs(t3Rect.top - rpRect.top) <= 1,
      paperTopClearUnderTier3: paperRect.top >= t3Rect.bottom + 10 && paperRect.top <= t3Rect.bottom + 24,
      pasteboardBgImage: getComputedStyle(pasteboard).backgroundImage,
      tabsCount: tabs.length,
      tilesCount: tiles.length,
      floatingDragCardPresent: Boolean(dragCard),
    };
  });
  auditReport.measurementsCheck.screenshotStable = stableDesktop1;

  const axeTab1 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-options', violations: axeTab1.violations.length, details: axeTab1.violations.map((v) => v.id) });

  // 2. Interactive Flow A: Floating Drag Card '+' Insert & Undo
  const suppBefore = await page.locator('.supp-block').count();
  await page.locator('.floating-drag-card').click();
  await page.waitForTimeout(80);
  const suppAfter = await page.locator('.supp-block').count();
  auditReport.interactions.floatingDropInsert = { suppBefore, suppAfter, passed: suppAfter === suppBefore + 1 };

  // 3. Interactive Flow B: Tab 2 'Konfigurationen' -> Solver Comparison
  await page.getByRole('tab', { name: /Konfigurationen/ }).click();
  await page.waitForTimeout(60);
  await page.getByRole('button', { name: 'Naive Greedy', exact: true }).click();
  await page.waitForTimeout(80);
  const greedyScore = Number(await page.locator('.gauge-num strong').textContent());
  await page.getByRole('button', { name: 'Annealing', exact: true }).click();
  await page.waitForTimeout(80);
  const saScore = Number(await page.locator('.gauge-num strong').textContent());
  await stableScreenshot('desktop-1440-rules-gauge.png');
  auditReport.interactions.solverComparison = {
    naiveGreedyScore: greedyScore,
    simulatedAnnealingScore: saScore,
    improvement: saScore - greedyScore,
    passed: saScore > greedyScore,
  };

  const axeTab2 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-config-solver', violations: axeTab2.violations.length, details: axeTab2.violations.map((v) => v.id) });

  // 4. Interactive Flow C: KI-Agenten-Pipeline Synthesis
  await page.getByRole('button', { name: 'KI-Pipeline' }).click();
  await page.waitForTimeout(60);
  await page.getByRole('button', { name: 'KI-Satzplan synthetisieren' }).click();
  await page.waitForTimeout(80);
  const traceCount = await page.locator('.trace-item').count();
  auditReport.interactions.kiPipeline = { traceCount, passed: traceCount === 3 };

  // 5. Interactive Flow D: IDML-XML, Canonical JSON & OIDC PKCE
  await page.getByRole('button', { name: 'IDML & OIDC' }).click();
  await page.waitForTimeout(60);
  const idmlOut = await page.locator('.export-code').textContent();
  await page.getByRole('button', { name: 'Canonical DTP-JSON' }).click();
  await page.waitForTimeout(60);
  const jsonOut = await page.locator('.export-code').textContent();
  await page.getByRole('button', { name: 'InDesign IDML-XML' }).click();
  await page.getByRole('button', { name: 'Prüfer' }).click();
  await page.waitForTimeout(80);
  await stableScreenshot('desktop-1440-idml-oidc.png');
  auditReport.interactions.exportAndOidc = {
    idmlValid: idmlOut.includes('<idPkg:Spread'),
    jsonValid: jsonOut.includes('dtp-layout-ast-v1.json'),
    passed: idmlOut.includes('<idPkg:Spread') && jsonOut.includes('dtp-layout-ast-v1.json'),
  };

  const axeTab3 = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  auditReport.axeWcag22AA.push({ state: '1440-tab-config-export', violations: axeTab3.violations.length, details: axeTab3.violations.map((v) => v.id) });

  // Reset to clean Tab 1 default view before responsive sweep
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(60);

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
      const splitCols = getComputedStyle(document.querySelector('.editor-split')).gridTemplateColumns.split(' ').length;
      const railVisible = getComputedStyle(document.querySelector('.left-rail')).display !== 'none';
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow,
        splitCols,
        railVisible,
      };
    });
    auditReport.viewports.push({ viewport: `${w}x${h}`, ...vpMetrics });
    if (w === 859) {
      await stableScreenshot('tablet-859-singlecol.png');
    }
    if (w === 390) {
      await stableScreenshot('mobile-390-canvas.png');
      const axeMob = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      auditReport.axeWcag22AA.push({ state: '390-mobile-canvas', violations: axeMob.violations.length, details: axeMob.violations.map((v) => v.id) });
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
    verifyUiPass: auditReport.designlangVerifyUi?.pass ?? auditReport.designlangVerifyUi,
  }, null, 2));

  assert.equal(auditReport.externalRequests.length, 0);
  assert.equal(auditReport.consoleErrors.length, 0);
  assert.equal(auditReport.measurementsCheck.railWidthPx, 64);
  assert.equal(auditReport.measurementsCheck.railTopBorderedCells, 5);
  assert.equal(auditReport.measurementsCheck.orangeCircleCount, 1);
  assert.equal(auditReport.measurementsCheck.orangeCircleRadius, '50%');
  assert.equal(auditReport.measurementsCheck.tJunctionAligned, true);
  assert.equal(auditReport.measurementsCheck.paperTopClearUnderTier3, true);
  assert.equal(auditReport.measurementsCheck.tabsCount, 2);
  assert.equal(auditReport.measurementsCheck.tilesCount, 11);
  assert.equal(auditReport.interactions.floatingDropInsert.passed, true);
  assert.equal(auditReport.interactions.solverComparison.passed, true);
  assert.equal(auditReport.interactions.kiPipeline.passed, true);
  assert.equal(auditReport.interactions.exportAndOidc.passed, true);
  for (const a of auditReport.axeWcag22AA) {
    assert.equal(a.violations, 0, `Axe violation in ${a.state}: ${JSON.stringify(a.details)}`);
  }
  assert.equal(auditReport.designlangSlop?.generic?.score, 0);
  assert.equal(auditReport.designlangVerifyUi?.pass, true);
  for (const vp of auditReport.viewports) {
    assert.equal(vp.overflow, false);
  }
} finally {
  await browser.close();
  server.close();
}
