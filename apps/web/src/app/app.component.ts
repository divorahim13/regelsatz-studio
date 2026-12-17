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
  readonly activeScenarioId = signal<string>(this.scenarios[0].id);
  readonly documentTitle = signal<string>('Hochschul-Satzrichtlinie 2027');
  readonly documentCode = signal<string>(this.scenarios[0].documentCode);
  readonly documentSector = signal<PresetScenario['sector']>(this.scenarios[0].sector);
  readonly rules = signal<DesignRuleSet>({ ...this.scenarios[0].rules });
  readonly blocks = signal<DtpContentBlock[]>(this.cloneBlocks(this.scenarios[0].blocks));

  readonly activeAlgorithm = signal<SolverAlgorithmId>('simulated_annealing');
  readonly solverSeed = signal<number>(2027);
  readonly historyStack = signal<DtpContentBlock[][]>([]);
  readonly redoStack = signal<DtpContentBlock[][]>([]);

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

  // Live heuristic solver evaluation
  readonly solverResult = computed(() =>
    this.api.runSolver(this.blocks(), this.rules(), this.activeAlgorithm(), this.solverSeed())
  );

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
    const session = await this.api.createDemoOidcPkceSession('dtp_engineer');
    this.oidcSession.set(session);
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalShortcut(ev: KeyboardEvent): void {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      this.commandModalOpen.update((v) => !v);
    } else if (ev.key === 'Escape' && this.commandModalOpen()) {
      this.commandModalOpen.set(false);
    }
  }

  loadScenario(scenarioId: string): void {
    const found = this.scenarios.find((s) => s.id === scenarioId);
    if (!found) return;
    this.pushUndoSnapshot();
    this.activeScenarioId.set(found.id);
    this.documentTitle.set(
      found.id === 'uni-leipzig-ki' ? 'Hochschul-Satzrichtlinie 2027' : found.title
    );
    this.documentCode.set(found.documentCode);
    this.documentSector.set(found.sector);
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
  }

  cycleScenario(): void {
    const idx = this.scenarios.findIndex((s) => s.id === this.activeScenarioId());
    const next = this.scenarios[(idx + 1) % this.scenarios.length];
    this.loadScenario(next.id);
  }

  resetCurrentScenario(): void {
    this.loadScenario(this.activeScenarioId());
    this.activeTab.set('options');
    this.showDtpGuides.set(false);
  }

  setAlgorithm(algo: SolverAlgorithmId): void {
    this.activeAlgorithm.set(algo);
  }

  optimizeAndOpenSolver(): void {
    this.activeAlgorithm.set('simulated_annealing');
    this.solverSeed.update((s) => s + 1);
    this.activeTab.set('config');
    this.configSection.set('solver');
    this.mobilePane.set('config');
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
  }

  quickInsertParagraphBlock(): void {
    const parDef = this.blockLibrary.find((d) => d.kind === 'lead_paragraph') ?? this.blockLibrary[2];
    this.addBlockFromLibrary(parDef);
  }

  undo(): void {
    const hist = this.historyStack();
    if (hist.length === 0) return;
    const prev = hist[hist.length - 1];
    this.redoStack.update((r) => [...r, this.cloneBlocks(this.blocks())]);
    this.historyStack.set(hist.slice(0, -1));
    this.blocks.set(prev);
  }

  redo(): void {
    const rd = this.redoStack();
    if (rd.length === 0) return;
    const next = rd[rd.length - 1];
    this.historyStack.update((h) => [...h, this.cloneBlocks(this.blocks())]);
    this.redoStack.set(rd.slice(0, -1));
    this.blocks.set(next);
  }

  selectFrame(blockId: string, ev?: Event): void {
    ev?.stopPropagation();
    this.selectedBlockId.update((cur) => (cur === blockId ? null : blockId));
  }

  removeSelectedBlock(): void {
    const selId = this.selectedBlockId();
    if (!selId || this.blocks().length <= 4) return;
    this.pushUndoSnapshot();
    this.blocks.update((list) => list.filter((b) => b.id !== selId));
    this.selectedBlockId.set(null);
  }

  runAgentBrief(): void {
    const text = this.agentPrompt().trim();
    if (!text) return;
    this.pushUndoSnapshot();
    const out = this.api.synthesizeFromGermanBrief(text, this.blocks(), this.rules());
    this.blocks.set(out.blocks);
    this.rules.set(out.rules);
    this.lastAgentPlan.set(out.plan);
    this.activeAlgorithm.set('simulated_annealing');
  }

  applyQuickBriefPreset(preset: string): void {
    this.agentPrompt.set(preset);
    this.runAgentBrief();
  }

  applyRuleFix(violation: RuleViolation): void {
    if (!violation.fixKey) return;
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
  }

  updateRuleNumber(field: 'marginSideMm' | 'bleedMm' | 'minContrastAa', value: number): void {
    const parsed = Number(value);
    if (Number.isNaN(parsed)) return;
    if (field === 'marginSideMm') {
      this.rules.update((r) => ({ ...r, marginSideMm: parsed, marginTopMm: parsed, marginBottomMm: parsed }));
    } else if (field === 'bleedMm') {
      this.rules.update((r) => ({ ...r, bleedMm: parsed }));
    } else if (field === 'minContrastAa') {
      this.rules.update((r) => ({ ...r, minContrastAa: parsed }));
    }
  }

  toggleForbidOrphans(): void {
    this.rules.update((r) => ({ ...r, forbidOrphansWidows: !r.forbidOrphansWidows }));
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

  downloadExportFile(): void {
    const isIdml = this.exportFormat() === 'idml';
    const ext = isIdml ? 'idml.xml' : 'dtp.json';
    const mime = isIdml ? 'application/xml;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([this.exportedCodePreview()], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.documentCode().toLowerCase()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  triggerPrintPdf(): void {
    window.print();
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
