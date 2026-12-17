import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentBriefPlanResponse,
  ConfigSectionId,
  DesignRuleSet,
  DtpBlockDefinition,
  DtpContentBlock,
  InspectorTabId,
  MobileWorkspacePane,
  OidcSessionState,
  PlacedDtpFrame,
  PresetScenario,
  RuleViolation,
  SolverAlgorithmId,
  SolverRunResult,
} from './core/contracts/dtp-api.contract';
import { StudioApiService } from './core/services/studio-api.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent implements OnInit {
  private readonly api = inject(StudioApiService);

  readonly scenarios = this.api.scenarios;
  readonly blockLibrary = this.api.blockLibrary;
  readonly twelveCols = Array.from({ length: 12 }, (_, i) => i + 1);

  // Core document & solver state (Signals)
  readonly scenarioCatalog = signal<PresetScenario[]>(this.api.scenarios);
  readonly activeScenarioId = signal<string>(this.api.scenarios[0].id);
  readonly documentTitle = signal<string>(this.api.scenarios[0].title);
  readonly documentCode = signal<string>(this.api.scenarios[0].documentCode);
  readonly documentSector = signal<PresetScenario['sector']>(this.api.scenarios[0].sector);
  readonly documentVersion = signal<number>(this.api.scenarios[0].version ?? 1);
  readonly rules = signal<DesignRuleSet>({ ...this.api.scenarios[0].rules });
  readonly blocks = signal<DtpContentBlock[]>(this.cloneBlocks(this.api.scenarios[0].blocks));

  readonly activeAlgorithm = signal<SolverAlgorithmId>('simulated_annealing');
  readonly solverSeed = signal<number>(2027);
  readonly historyStack = signal<DtpContentBlock[][]>([]);
  readonly redoStack = signal<DtpContentBlock[][]>([]);
  private readonly liveSolverOverride = signal<SolverRunResult | null>(null);
  private solverReqSeq = 0;
  private sliderSyncTimer: ReturnType<typeof setTimeout> | null = null;

  // Inspector 2-tab parity with Willy Leal ('options' = Opções, 'config' = Configurações)
  readonly activeTab = signal<InspectorTabId>('options');
  readonly configSection = signal<ConfigSectionId>('solver');
  readonly mobilePane = signal<MobileWorkspacePane>('canvas');
  readonly selectedBlockId = signal<string | null>(null);
  readonly commandModalOpen = signal<boolean>(false);

  // Formatting ribbon state & DTP guides (clean editorial view by default, toggleable 12-col guides)
  readonly selectedStylePreset = signal<string>('Titel');
  readonly selectedFontFamily = signal<string>('Georgia / Inter');
  readonly selectedFontSizePt = signal<string>('14');
  readonly textAlignMode = signal<'left' | 'center' | 'right' | 'justify'>('left');
  readonly boldActive = signal<boolean>(false);
  readonly italicActive = signal<boolean>(false);
  readonly underlineActive = signal<boolean>(false);

  readonly showDtpGuides = signal<boolean>(false);
  readonly showBaseline4pt = signal<boolean>(false);
  readonly showReadingOrder = signal<boolean>(false);

  // KI-Agenten-Pipeline state
  readonly agentPrompt = signal<string>(
    'Füge ein DIN-Normzitat (6 Spalten) und ein IDML-Datenfeld hinzu; prüfe 3 mm Beschnitt und WCAG-AA-Kontrast.'
  );
  readonly lastAgentPlan = signal<AgentBriefPlanResponse | null>(null);

  // Export & OIDC PKCE state
  readonly exportFormat = signal<'idml' | 'json'>('idml');
  readonly copyFeedback = signal<string | null>(null);
  readonly oidcSession = signal<OidcSessionState | null>(null);

  // Live heuristic solver evaluation (instant deterministic compute + authoritative FastAPI/PG hydration)
  readonly localSolverResult = computed(() =>
    this.api.runSolver(this.blocks(), this.rules(), this.activeAlgorithm(), this.solverSeed())
  );

  readonly solverResult = computed(() => {
    const live = this.liveSolverOverride();
    const local = this.localSolverResult();
    if (
      live &&
      live.algorithm === local.algorithm &&
      live.seed === local.seed &&
      live.frames.length === local.frames.length
    ) {
      return live;
    }
    return local;
  });

  readonly activeHeadlineFont = computed<string | null>(() => {
    const f = this.selectedFontFamily();
    if (f === 'Inter Grotesk') return 'var(--rs-font-sans)';
    if (f === 'Georgia Serif') return 'var(--rs-font-serif)';
    return null;
  });

  readonly activeBodyFont = computed<string | null>(() => {
    const f = this.selectedFontFamily();
    if (f === 'Georgia Serif') return 'var(--rs-font-serif)';
    if (f === 'Inter Grotesk') return 'var(--rs-font-sans)';
    return null;
  });

  readonly activeBodyFontSizePx = computed<number | null>(() => {
    const parsed = Number(this.selectedFontSizePt());
    return Number.isFinite(parsed) && parsed !== 14 ? parsed : null;
  });

  readonly heroFrame = computed(() =>
    this.solverResult().frames.find((f) => f.block.kind === 'hero_figure') ?? null
  );

  readonly titleFrame = computed(() =>
    this.solverResult().frames.find((f) => f.block.kind === 'editorial_title') ?? null
  );

  readonly leadFrame = computed(() =>
    this.solverResult().frames.find((f) => f.block.kind === 'lead_paragraph') ?? null
  );

  readonly supplementaryFrames = computed(() => {
    const heroId = this.heroFrame()?.block.id;
    const titleId = this.titleFrame()?.block.id;
    const leadId = this.leadFrame()?.block.id;
    return this.solverResult().frames.filter(
      (f) => f.block.id !== heroId && f.block.id !== titleId && f.block.id !== leadId
    );
  });

  readonly selectedFrame = computed<PlacedDtpFrame | null>(() => {
    const id = this.selectedBlockId();
    if (!id) return null;
    return this.solverResult().frames.find((f) => f.block.id === id) ?? null;
  });

  readonly scoreArcDashOffset = computed(() => {
    const score = this.solverResult().score;
    const circumference = 175.9;
    return Number((circumference * (1 - score / 100)).toFixed(2));
  });

  readonly trajectorySvgPoints = computed(() => {
    const pts = this.solverResult().trajectory;
    if (pts.length === 0) return '8,58 252,58';
    if (pts.length === 1) {
      const y = this.scoreToChartY(pts[0].score);
      return `8,${y} 252,${y}`;
    }
    return pts
      .map((pt, idx) => {
        const x = Number((8 + (idx / (pts.length - 1)) * 244).toFixed(1));
        const y = this.scoreToChartY(pt.score);
        return `${x},${y}`;
      })
      .join(' ');
  });

  readonly baselineChartY = computed(() => this.scoreToChartY(this.solverResult().baselineGreedyScore));

  readonly exportedCodePreview = computed(() => {
    const res = this.solverResult();
    if (this.exportFormat() === 'idml') {
      return this.api.exportIdmlXml(this.documentTitle(), this.documentCode(), this.rules(), res);
    }
    return this.api.exportCanonicalAstJson(this.documentTitle(), this.documentCode(), this.rules(), res);
  });

  async ngOnInit(): Promise<void> {
    const isLive = await this.api.detectLiveBackend();
    const session = await this.api.createDemoOidcPkceSession('dtp_engineer');
    this.oidcSession.set(session);

    if (isLive) {
      const liveScenarios = await this.api.fetchLiveScenarios();
      if (liveScenarios && liveScenarios.length > 0) {
        this.scenarioCatalog.set(liveScenarios);
        const current = liveScenarios.find((s) => s.id === this.activeScenarioId());
        if (current?.version) {
          this.documentVersion.set(current.version);
        }
      }
      void this.syncSolverWithBackend();
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalShortcut(ev: KeyboardEvent): void {
    const tag = (ev.target as HTMLElement | null)?.tagName?.toLowerCase();
    const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select';

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      this.commandModalOpen.update((v) => !v);
      return;
    }
    if (ev.key === 'Escape' && this.commandModalOpen()) {
      this.commandModalOpen.set(false);
      return;
    }
    if (!isEditable && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) {
        this.redo();
      } else {
        this.undo();
      }
      return;
    }
    if (!isEditable && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      this.redo();
    }
  }

  loadScenario(scenarioId: string): void {
    const found =
      this.scenarioCatalog().find((s) => s.id === scenarioId) ??
      this.scenarios.find((s) => s.id === scenarioId);
    if (!found) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    this.activeScenarioId.set(found.id);
    this.documentTitle.set(
      found.id === 'uni-leipzig-ki' ? 'Hochschul-Satzrichtlinie 2027' : found.title
    );
    this.documentCode.set(found.documentCode);
    this.documentSector.set(found.sector);
    this.documentVersion.set(found.version ?? 1);
    this.rules.set({ ...found.rules });
    this.blocks.set(this.cloneBlocks(found.blocks));
    this.selectedBlockId.set(null);
    this.lastAgentPlan.set(null);
    if (found.id === 'behoerde-merkblatt-audit') {
      this.activeAlgorithm.set('naive_greedy');
      this.activeTab.set('config');
      this.configSection.set('solver');
      this.showDtpGuides.set(true);
    } else {
      this.activeAlgorithm.set('simulated_annealing');
    }
    this.commandModalOpen.set(false);
    void this.syncSolverWithBackend();
  }

  cycleScenario(): void {
    const list = this.scenarioCatalog();
    const idx = list.findIndex((s) => s.id === this.activeScenarioId());
    const next = list[(idx + 1) % list.length];
    this.loadScenario(next.id);
  }

  resetCurrentScenario(): void {
    const found =
      this.scenarioCatalog().find((s) => s.id === this.activeScenarioId()) ??
      this.scenarios[0];
    this.historyStack.set([]);
    this.redoStack.set([]);
    this.liveSolverOverride.set(null);
    this.documentTitle.set(
      found.id === 'uni-leipzig-ki' ? 'Hochschul-Satzrichtlinie 2027' : found.title
    );
    this.documentCode.set(found.documentCode);
    this.documentSector.set(found.sector);
    this.documentVersion.set(found.version ?? 1);
    this.rules.set({ ...found.rules });
    this.blocks.set(this.cloneBlocks(found.blocks));
    this.selectedBlockId.set(null);
    this.lastAgentPlan.set(null);
    this.activeAlgorithm.set('simulated_annealing');
    this.activeTab.set('options');
    this.showDtpGuides.set(false);
    this.selectedFontFamily.set('Georgia / Inter');
    this.selectedFontSizePt.set('14');
    this.textAlignMode.set('left');
    this.boldActive.set(false);
    this.italicActive.set(false);
    this.underlineActive.set(false);
    void this.syncSolverWithBackend();
  }

  setAlgorithm(algo: SolverAlgorithmId): void {
    this.liveSolverOverride.set(null);
    this.activeAlgorithm.set(algo);
    void this.syncSolverWithBackend();
  }

  optimizeAndOpenSolver(): void {
    this.liveSolverOverride.set(null);
    this.activeAlgorithm.set('simulated_annealing');
    this.solverSeed.update((s) => s + 1);
    this.activeTab.set('config');
    this.configSection.set('solver');
    this.mobilePane.set('config');
    void this.syncSolverWithBackend();
    void this.persistCurrentDocument();
  }

  openCodeExport(): void {
    this.activeTab.set('config');
    this.configSection.set('export');
    this.mobilePane.set('config');
  }

  openKiSection(): void {
    this.activeTab.set('config');
    this.configSection.set('ki');
    this.mobilePane.set('config');
  }

  addBlockFromLibrary(def: DtpBlockDefinition): void {
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    const current = this.blocks().slice();
    const created = this.api.createBlockFromDefinition(def, current.length + 1);
    const footerIdx = current.findIndex((b) => b.kind === 'imprint_footer');
    if (footerIdx >= 0 && def.kind !== 'imprint_footer') {
      current.splice(footerIdx, 0, created);
    } else {
      current.push(created);
    }
    this.blocks.set(current);
    this.selectedBlockId.set(created.id);
    void this.syncSolverWithBackend();
  }

  quickInsertParagraphBlock(): void {
    const parDef = this.blockLibrary.find((d) => d.kind === 'lead_paragraph') ?? this.blockLibrary[2];
    this.addBlockFromLibrary(parDef);
  }

  undo(): void {
    const hist = this.historyStack();
    if (hist.length === 0) return;
    const prev = hist[hist.length - 1];
    this.liveSolverOverride.set(null);
    this.redoStack.update((r) => [...r, this.cloneBlocks(this.blocks())]);
    this.historyStack.set(hist.slice(0, -1));
    this.blocks.set(prev);
    void this.syncSolverWithBackend();
  }

  redo(): void {
    const rd = this.redoStack();
    if (rd.length === 0) return;
    const next = rd[rd.length - 1];
    this.liveSolverOverride.set(null);
    this.historyStack.update((h) => [...h, this.cloneBlocks(this.blocks())]);
    this.redoStack.set(rd.slice(0, -1));
    this.blocks.set(next);
    void this.syncSolverWithBackend();
  }

  selectFrame(blockId: string, ev?: Event): void {
    ev?.stopPropagation();
    this.selectedBlockId.update((cur) => (cur === blockId ? null : blockId));
  }

  removeSelectedBlock(): void {
    const selId = this.selectedBlockId();
    if (!selId || this.blocks().length <= 4) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    this.blocks.update((list) => list.filter((b) => b.id !== selId));
    this.selectedBlockId.set(null);
    void this.syncSolverWithBackend();
  }

  runAgentBrief(): void {
    const text = this.agentPrompt().trim();
    if (!text) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    const snapshotBlocks = this.cloneBlocks(this.blocks());
    const snapshotRules = { ...this.rules() };

    // Instant deterministic preview followed by authoritative FastAPI + PG16 hydration
    const out = this.api.synthesizeFromGermanBrief(text, snapshotBlocks, snapshotRules);
    this.blocks.set(out.blocks);
    this.rules.set(out.rules);
    this.lastAgentPlan.set(out.plan);
    this.activeAlgorithm.set('simulated_annealing');

    if (this.api.isLiveBackendActive()) {
      void this.api
        .planAgentViaBackend(this.documentCode(), text, snapshotBlocks, snapshotRules, this.solverSeed())
        .then((remote) => {
          if (!remote) return;
          this.blocks.set(remote.blocks);
          this.rules.set(remote.rules);
          this.lastAgentPlan.set(remote.plan);
          if (remote.verifiedSolverResult) {
            this.liveSolverOverride.set(remote.verifiedSolverResult);
          }
        });
    }
  }

  applyQuickBriefPreset(preset: string): void {
    this.agentPrompt.set(preset);
    this.runAgentBrief();
  }

  applyRuleFix(violation: RuleViolation): void {
    if (!violation.fixKey) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    switch (violation.fixKey) {
      case 'run_annealing':
        this.activeAlgorithm.set('simulated_annealing');
        break;
      case 'fix_contrast':
        this.blocks.update((list) =>
          list.map((b) =>
            b.id === violation.blockId || b.contrastRatio < this.rules().minContrastAa
              ? { ...b, contrastRatio: 7.2 }
              : b
          )
        );
        break;
      case 'fix_dpi':
        this.blocks.update((list) =>
          list.map((b) =>
            b.id === violation.blockId || (b.imageDpi !== undefined && b.imageDpi < 300)
              ? { ...b, imageDpi: 320, title: b.title.replace('180 DPI — Prüffall!', '320 DPI Vektor-Asset') }
              : b
          )
        );
        break;
      case 'fix_orphans':
        this.blocks.update((list) =>
          list.map((b) => (b.hasOrphanLine ? { ...b, hasOrphanLine: false } : b))
        );
        break;
      case 'fix_margins':
        this.rules.update((r) => ({
          ...r,
          marginTopMm: Math.max(10, r.marginTopMm - 3),
          marginBottomMm: Math.max(10, r.marginBottomMm - 3),
        }));
        this.blocks.update((list) =>
          list.map((b) => ({ ...b, baseHeightMm: Math.max(10, Number((b.baseHeightMm * 0.9).toFixed(1))) }))
        );
        break;
    }
    void this.syncSolverWithBackend();
  }

  updateRuleNumber(field: 'marginSideMm' | 'bleedMm' | 'minContrastAa', value: number): void {
    const parsed = Number(value);
    if (Number.isNaN(parsed)) return;
    this.liveSolverOverride.set(null);
    if (field === 'marginSideMm') {
      this.rules.update((r) => ({ ...r, marginSideMm: parsed, marginTopMm: parsed, marginBottomMm: parsed }));
    } else if (field === 'bleedMm') {
      this.rules.update((r) => ({ ...r, bleedMm: parsed }));
    } else if (field === 'minContrastAa') {
      this.rules.update((r) => ({ ...r, minContrastAa: parsed }));
    }
    if (this.sliderSyncTimer) clearTimeout(this.sliderSyncTimer);
    this.sliderSyncTimer = setTimeout(() => {
      this.sliderSyncTimer = null;
      void this.syncSolverWithBackend();
    }, 180);
  }

  toggleForbidOrphans(): void {
    this.liveSolverOverride.set(null);
    this.rules.update((r) => ({ ...r, forbidOrphansWidows: !r.forbidOrphansWidows }));
    void this.syncSolverWithBackend();
  }

  async switchOidcRole(role: 'dtp_engineer' | 'publikations_pruefer'): Promise<void> {
    const session = await this.api.createDemoOidcPkceSession(role);
    this.oidcSession.set(session);
  }

  async copyExportToClipboard(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.exportedCodePreview());
      this.copyFeedback.set('In Zwischenablage kopiert');
    } catch {
      this.copyFeedback.set('Bereit zum Download');
    }
    setTimeout(() => this.copyFeedback.set(null), 2200);
  }

  async downloadExportFile(): Promise<void> {
    const format = this.exportFormat();
    const ext = format === 'idml' ? 'idml.xml' : 'dtp.json';
    const mime = format === 'idml' ? 'application/xml;charset=utf-8' : 'application/json;charset=utf-8';
    const remoteBlob = await this.api.exportViaBackend(
      format,
      this.documentTitle(),
      this.documentCode(),
      this.rules(),
      this.solverResult()
    );
    const blob = remoteBlob ?? new Blob([this.exportedCodePreview()], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.documentCode().toLowerCase()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async triggerPrintPdf(): Promise<void> {
    const pdfBlob = await this.api.exportViaBackend(
      'pdf',
      this.documentTitle(),
      this.documentCode(),
      this.rules(),
      this.solverResult()
    );
    if (pdfBlob) {
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.documentCode().toLowerCase()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    window.print();
  }

  private async syncSolverWithBackend(): Promise<void> {
    if (!this.api.isLiveBackendActive()) return;
    const reqId = ++this.solverReqSeq;
    const remote = await this.api.optimizeViaBackend(
      this.documentCode(),
      this.blocks(),
      this.rules(),
      this.activeAlgorithm(),
      this.solverSeed()
    );
    if (remote && reqId === this.solverReqSeq) {
      this.liveSolverOverride.set(remote);
    }
  }

  private async persistCurrentDocument(): Promise<void> {
    if (!this.api.isLiveBackendActive()) return;
    // Respect RBAC cleanly on the client too (server still strictly enforces 403 for non-engineers)
    if (!this.oidcSession()?.roles.includes('dtp_engineer')) return;
    const res = await this.api.saveDocumentViaBackend(
      this.documentCode(),
      this.documentTitle(),
      this.rules(),
      this.blocks(),
      this.documentVersion()
    );
    if (res.ok) {
      this.documentVersion.set(res.version);
    } else if (res.status === 409 && res.currentVersion) {
      this.documentVersion.set(res.currentVersion);
    }
  }

  private pushUndoSnapshot(): void {
    this.historyStack.update((h) => [...h.slice(-12), this.cloneBlocks(this.blocks())]);
    this.redoStack.set([]);
  }

  private scoreToChartY(score: number): number {
    const clamped = Math.max(20, Math.min(100, score));
    return Number((62 - ((clamped - 20) / 80) * 50).toFixed(1));
  }

  private cloneBlocks(src: DtpContentBlock[]): DtpContentBlock[] {
    return src.map((b) => ({
      ...b,
      tableRows: b.tableRows ? b.tableRows.map((r) => ({ ...r })) : undefined,
      metrics: b.metrics ? b.metrics.map((m) => ({ ...m })) : undefined,
    }));
  }
}
