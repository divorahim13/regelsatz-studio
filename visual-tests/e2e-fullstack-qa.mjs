/**
 * RegelSatz Studio — Full-Stack Live E2E, Edge-Case, Security & Persistence QA Suite
 * Tests live Angular 19 (:4200) -> NestJS Gateway (:4100) -> FastAPI Solver (:8100) + PostgreSQL 16 (:55436)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const requirePlaywright = createRequire(
  'C:\\Users\\MAS DIVO\\Documents\\Codex\\2026-12-17\\berkas-checkpoint-penguncian-desain-ui-ux\\work\\m4-vela-wide\\web\\package.json'
);
const { chromium } = requirePlaywright('playwright');

const requirePg = createRequire(
  'C:\\Users\\MAS DIVO\\.gemini\\antigravity\\scratch\\regelsatz-studio\\services\\gateway\\package.json'
);
const { Client } = requirePg('pg');

const liveUrl = 'http://127.0.0.1:4200';
const pgUrl = process.env.DATABASE_URL || 'postgresql://regelsatz@127.0.0.1:55436/regelsatz_studio';

const report = {
  timestamp: new Date().toISOString(),
  liveUrl,
  consoleErrors: [],
  pageErrors: [],
  failedHttp: [],
  externalRequests: [],
  apiCallsObserved: [],
  idlePollingRequests4s: 0,
  checks: {},
};

const pg = new Client({ connectionString: pgUrl });
await pg.connect();

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();

  let recordingIdle = false;
  let idleCount = 0;

  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => report.pageErrors.push(err.message));
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('http://localhost:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
      report.externalRequests.push(url);
    }
    if (recordingIdle && (url.includes('/api/') || url.includes('/oauth/') || url.includes('/health'))) {
      idleCount += 1;
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/api/') || url.includes('/oauth/') || url.includes('/health')) {
      report.apiCallsObserved.push({ method: res.request().method(), path: new URL(url).pathname, status: res.status() });
      if (res.status() >= 400) {
        report.failedHttp.push({ method: res.request().method(), url, status: res.status() });
      }
    }
  });

  // 1. Live Boot + Real OIDC PKCE S256 Handshake + Zero Idle Polling
  await page.goto(liveUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  const bootPaths = report.apiCallsObserved.map((c) => `${c.method} ${c.path}:${c.status}`);
  report.checks.bootLiveStack = {
    healthOk: bootPaths.includes('GET /health:200'),
    oauthAuthorizeOk: bootPaths.includes('POST /oauth/authorize:201'),
    oauthTokenOk: bootPaths.includes('POST /oauth/token:201'),
    scenariosOk: bootPaths.includes('GET /api/v1/scenarios:200'),
    solverInitOk: bootPaths.includes('POST /api/v1/solver/optimize:201'),
  };
  assert.equal(report.checks.bootLiveStack.healthOk, true);
  assert.equal(report.checks.bootLiveStack.oauthAuthorizeOk, true);
  assert.equal(report.checks.bootLiveStack.oauthTokenOk, true);
  assert.equal(report.checks.bootLiveStack.scenariosOk, true);
  assert.equal(report.checks.bootLiveStack.solverInitOk, true);

  recordingIdle = true;
  await page.waitForTimeout(3500);
  recordingIdle = false;
  report.idlePollingRequests4s = idleCount;
  assert.equal(idleCount, 0, 'Detected unexpected idle background polling!');

  // 2. Test ALL 11 Block Tiles + Delete + Ctrl+Z Undo + Ctrl+Y Redo
  const tileButtons = page.locator('.tiles-grid-11 .tile-item');
  const tileCount = await tileButtons.count();
  assert.equal(tileCount, 11);

  const initialSuppCount = await page.locator('.supp-block').count();
  for (let i = 0; i < 11; i++) {
    await tileButtons.nth(i).click();
    await page.waitForTimeout(70);
  }
  const afterAll11 = await page.locator('.supp-block').count();
  // 10 distinct new blocks inserted + Fußzeile smartly focuses existing footer (preventing duplicate footer violation)
  assert.equal(afterAll11, initialSuppCount + 10, '10 new blocks inserted + existing Fußzeile focused without duplicate');

  // Verify newly added Tabelle has actual rows, Kennzahlen has KPI items, Spalten has 2 paragraphs, Abbildung has real <img>
  const tableRowsCount = await page.locator('.paper-spec-table tbody tr').count();
  const kpiItemsCount = await page.locator('.supp-kpi-item').count();
  const twoColParas = await page.locator('.supp-cols-pair p').count();
  const addedFigures = await page.locator('.supp-figure-img').count();
  assert.ok(tableRowsCount >= 5, `Expected >= 5 table rows after adding Tabelle tile, got ${tableRowsCount}`);
  assert.ok(kpiItemsCount >= 8, `Expected >= 8 KPI items after adding Kennzahlen tile, got ${kpiItemsCount}`);
  assert.ok(twoColParas >= 2, `Expected >= 2 two-col paragraphs after adding Spalten tile, got ${twoColParas}`);
  assert.ok(addedFigures >= 1, `Expected real <img> figure after adding Abbildung tile, got ${addedFigures}`);

  // Delete currently selected block via 'Entfernen'
  await page.getByRole('button', { name: 'Entfernen', exact: true }).click();
  await page.waitForTimeout(70);
  const afterDelete = await page.locator('.supp-block').count();
  assert.equal(afterDelete, afterAll11 - 1);

  // Undo via Ctrl+Z restores deleted block
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(80);
  assert.equal(await page.locator('.supp-block').count(), afterAll11);

  // Redo via Ctrl+Y removes it again
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(80);
  assert.equal(await page.locator('.supp-block').count(), afterDelete);

  report.checks.all11TilesAndUndoRedo = {
    initialSuppCount,
    afterAll11,
    afterDelete,
    tableRowsCount,
    kpiItemsCount,
    twoColParas,
    addedFigures,
    passed: true,
  };

  // Reset cleanly via 'X' button
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(120);
  assert.equal(await page.locator('.supp-block').count(), initialSuppCount);

  // 3. Tier 3 Custom Dropdowns, Formatting, Lists, Style Preset & Undo
  await page.locator('#fmt-size-select').click();
  await page.getByRole('option', { name: '18', exact: true }).click();
  await page.locator('#fmt-font-select').click();
  await page.getByRole('option', { name: 'Inter Grotesk', exact: true }).click();
  await page.getByRole('button', { name: 'Zentriert', exact: true }).click();
  await page.getByRole('button', { name: 'Nummerierte Liste', exact: true }).click();
  await page.waitForTimeout(60);
  const fmtResult = await page.evaluate(() => {
    const ol = document.querySelector('ol.paper-body-list');
    return {
      hasNumberedList: Boolean(ol),
      fontSize: ol ? getComputedStyle(ol).fontSize : '',
      textAlign: ol ? getComputedStyle(ol).textAlign : '',
    };
  });
  assert.equal(fmtResult.hasNumberedList, true);
  assert.equal(fmtResult.fontSize, '18px');
  assert.equal(fmtResult.textAlign, 'center');
  // Undo formatting via Ctrl+Z restores paragraph from numbered list!
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('ol.paper-body-list').count(), 0);
  await page.locator('.doc-close-btn').click();
  await page.waitForTimeout(100);
  report.checks.tier3Formatting = { ...fmtResult, undoFormattingWorked: true, passed: true };

  // 4. Scenario Switching via Ctrl+K Search + Behörde Table Headers & Full Auto-Repair + Verband Factsheet
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(80);
  await page.locator('#modal-search-input').fill('Behörde');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.modal-row').count(), 1);
  await page.locator('.modal-row', { hasText: 'Behörde' }).click();
  await page.waitForTimeout(250);

  const behoerdeTableHead = await page.locator('.paper-spec-table thead tr').textContent();
  assert.ok(behoerdeTableHead.includes('Antragsart'), `Expected Behörde custom table headers, got ${behoerdeTableHead}`);

  const behoerdeLead = await page.locator('.paper-body-p').textContent();
  assert.ok(behoerdeLead.includes('Hurenkind'), 'Behörde scenario must display its own dynamic body copy');

  const violsBefore = await page.locator('.viol-card').count();
  assert.ok(violsBefore >= 3, `Expected >= 3 intentional violations on Behörde stress case, got ${violsBefore}`);

  // Click Auto-Repair repeatedly until 0 violations remain (max 8 iterations safety guard)
  for (let step = 0; step < 8; step++) {
    const fixBtns = page.locator('.autofix-btn');
    if ((await fixBtns.count()) === 0) break;
    await fixBtns.first().click();
    await page.waitForTimeout(140);
  }
  const violsAfter = await page.locator('.viol-card').count();
  const scoreAfterRepair = Number(await page.locator('.gauge-num strong').textContent());
  assert.equal(violsAfter, 0, `Expected 0 remaining violations after Auto-Repair, got ${violsAfter}`);
  assert.ok(scoreAfterRepair >= 94, `Expected score >= 94 after Auto-Repair, got ${scoreAfterRepair}`);

  // Switch to Verband Factsheet via Ctrl+K
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(80);
  await page.locator('.modal-row', { hasText: 'Verband' }).click();
  await page.waitForTimeout(250);
  const verbandLead = await page.locator('.paper-body-p').textContent();
  assert.ok(verbandLead.includes('1.420'), 'Verband scenario must display its own lead copy');

  // Switch back to Hochschule
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(80);
  await page.locator('.modal-row', { hasText: 'Hochschule' }).click();
  await page.waitForTimeout(250);

  report.checks.scenariosAndAutoRepair = {
    violsBefore,
    violsAfter,
    scoreAfterRepair,
    behoerdeDynamicCopy: true,
    verbandDynamicCopy: true,
    passed: true,
  };

  // 5. Live 'Dokument prüfen' -> Persists to PostgreSQL 16 (documents + solver_runs)
  const runsBeforeRes = await pg.query('SELECT COUNT(*)::int AS cnt FROM solver_runs');
  await page.locator('.gerar-cta-btn').first().click();
  await page.waitForTimeout(400);
  const runsAfterRes = await pg.query('SELECT COUNT(*)::int AS cnt FROM solver_runs');
  assert.ok(runsAfterRes.rows[0].cnt > runsBeforeRes.rows[0].cnt, 'Dokument prüfen must persist a solver_run in PostgreSQL 16');
  report.checks.postgresPersistence = {
    runsBefore: runsBeforeRes.rows[0].cnt,
    runsAfter: runsAfterRes.rows[0].cnt,
    passed: true,
  };

  // 6. Live 3-Stage KI-Agenten-Pipeline + PII-Guard Verification in Real PostgreSQL 16
  await page.getByRole('button', { name: 'KI-Pipeline', exact: true }).click();
  await page.waitForTimeout(80);
  const piiEmail = 'qa.e2e.secret@uni-berlin.de';
  const piiIban = 'DE44500105175407324931';
  await page.locator('#ki-prompt-box').fill(
    `Füge ein Normzitat und IDML-Datenfeld hinzu; Ansprechpartner ${piiEmail}, Konto ${piiIban}, 5 mm Beschnitt.`
  );
  await page.getByRole('button', { name: 'KI-Satzplan synthetisieren' }).click();
  await page.waitForTimeout(450);

  const traceSteps = await page.locator('.trace-item').count();
  assert.equal(traceSteps, 3);

  const piiLeakCheck = await pg.query(
    `SELECT COUNT(*)::int AS cnt FROM agent_plans WHERE prompt_sanitized LIKE $1 OR prompt_sanitized LIKE $2`,
    [`%${piiEmail}%`, `%${piiIban}%`]
  );
  assert.equal(piiLeakCheck.rows[0].cnt, 0, 'PII leaked into PostgreSQL agent_plans!');
  const sanitizedRowCheck = await pg.query(
    `SELECT prompt_sanitized, pii_redactions_count FROM agent_plans ORDER BY id DESC LIMIT 1`
  );
  assert.ok(sanitizedRowCheck.rows[0].pii_redactions_count >= 2);
  report.checks.kiPipelineAndPiiGuard = {
    traceSteps,
    pgPiiLeaks: piiLeakCheck.rows[0].cnt,
    redactionsRecorded: sanitizedRowCheck.rows[0].pii_redactions_count,
    passed: true,
  };

  // 7. Live Exporters (IDML-XML, DTP-JSON, Real ReportLab PDF) + OIDC PKCE Role Switch
  await page.getByRole('button', { name: 'IDML & OIDC', exact: true }).click();
  await page.waitForTimeout(100);

  // Trigger live IDML download
  const [idmlDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '.idml.xml laden' }).click(),
  ]);
  assert.ok(idmlDl.suggestedFilename().endsWith('.idml.xml'));

  // Trigger live JSON download
  await page.getByRole('button', { name: 'Canonical DTP-JSON', exact: true }).click();
  await page.waitForTimeout(60);
  const [jsonDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '.dtp.json laden' }).click(),
  ]);
  assert.ok(jsonDl.suggestedFilename().endsWith('.dtp.json'));

  // Trigger live ReportLab DIN A4 PDF download via Tier 3 link/print icon
  const [pdfDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Verknüpfung und Druckausgabe' }).click(),
  ]);
  const pdfPath = await pdfDl.path();
  const pdfBytes = fs.readFileSync(pdfPath);
  assert.ok(pdfDl.suggestedFilename().endsWith('.pdf'));
  assert.equal(pdfBytes.subarray(0, 7).toString('ascii'), '%PDF-1.');

  // Live OIDC PKCE role switch -> triggers fresh /oauth/authorize + /oauth/token
  const authBefore = report.apiCallsObserved.filter((c) => c.path === '/oauth/token').length;
  await page.getByRole('button', { name: 'Prüfer', exact: true }).click();
  await page.waitForTimeout(300);
  const authAfter = report.apiCallsObserved.filter((c) => c.path === '/oauth/token').length;
  assert.equal(authAfter, authBefore + 1, 'Role switch must execute real PKCE S256 token exchange');

  // Edge case: Prüfer clicking 'Dokument prüfen' must run live solver WITHOUT triggering a 403 PUT console error
  await page.locator('.gerar-cta-btn').first().click();
  await page.waitForTimeout(300);

  // Edge case: Prüfer trying to insert a block via floating '+' is cleanly blocked by RBAC read-only guard
  const countBeforePruefer = await page.locator('.supp-block').count();
  await page.locator('.floating-drag-card').click();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.supp-block').count(), countBeforePruefer, 'Prüfer read-only role must block canvas mutations');

  report.checks.liveExportsAndOidc = {
    idmlFile: idmlDl.suggestedFilename(),
    jsonFile: jsonDl.suggestedFilename(),
    pdfFile: pdfDl.suggestedFilename(),
    pdfBytes: pdfBytes.length,
    pkceTokenExchanges: authAfter,
    passed: true,
  };

  // Final strict assertions: ZERO errors across the entire interactive live journey
  assert.equal(report.consoleErrors.length, 0, `Console errors: ${JSON.stringify(report.consoleErrors)}`);
  assert.equal(report.pageErrors.length, 0, `Page errors: ${JSON.stringify(report.pageErrors)}`);
  assert.equal(report.failedHttp.length, 0, `Failed HTTP: ${JSON.stringify(report.failedHttp)}`);
  assert.equal(report.externalRequests.length, 0, `External requests: ${JSON.stringify(report.externalRequests)}`);

  fs.writeFileSync(
    path.join('C:\\Users\\MAS DIVO\\.gemini\\antigravity\\scratch\\regelsatz-studio', 'visual-tests', 'fullstack-qa-report.json'),
    JSON.stringify(report, null, 2)
  );
  console.log('FULLSTACK_QA_PASS:', JSON.stringify({
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length,
    failedHttp: report.failedHttp.length,
    externalRequests: report.externalRequests.length,
    idlePollingRequests4s: report.idlePollingRequests4s,
    totalLiveApiCalls: report.apiCallsObserved.length,
    checks: report.checks,
  }, null, 2));
} finally {
  await browser.close();
  await pg.end();
}
