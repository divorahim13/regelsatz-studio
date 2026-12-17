import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentBriefPlanResponse,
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
  readonly rulerTicksX = [0, 30, 60, 90, 120, 150, 180, 210];
  readonly rulerTicksY = [0, 40, 80, 120, 160, 200, 240, 280];
  readonly twelveCols = Array.from({ length: 12 }, (_, i) => i + 1);

  // Core document & solver state (Signals)
  readonly activeScenarioId = signal<string>(this.scenarios[0].id);
  readonly documentTitle = signal<string>(this.scenarios[0].title);
  readonly documentCode = signal<string>(this.scenarios[0].documentCode);
  readonly documentSector = signal<PresetScenario['sector']>(this.scenarios[0].sector);
  readonly rules = signal<DesignRuleSet>({ ...this.scenarios[0].rules });
  readonly blocks = signal<DtpContentBlock[]>(this.cloneBlocks(this.scenarios[0].blocks));

  readonly activeAlgorithm = signal<SolverAlgorithmId>('simulated_annealing');
  readonly solverSeed = signal<number>(2027);

  // Inspector & responsive navigation state
  readonly activeTab = signal<InspectorTabId>('blocks');
  readonly mobilePane = signal<MobileWorkspacePane>('canvas');
  readonly selectedBlockId = signal<string | null>('blk-h1');
  readonly blockSearchQuery = signal<string>('');
  readonly commandModalOpen = signal<boolean>(false);

  // DTP Canvas overlay toggles
  readonly showGrid12 = signal<boolean>(true);
  readonly showBaseline4pt = signal<boolean>(false);
  readonly showBleed3mm = signal<boolean>(true);
  readonly showReadingOrder = signal<boolean>(false);
  readonly showViolationHeatmap = signal<boolean>(true);
  readonly previewCleanMode = signal<boolean>(false);
  readonly zoomPct = signal<number>(100);

  // KI-Agenten-Pipeline state
  readonly agentPrompt = signal<string>(
    'Füge ein DIN-Normzitat (6 Spalten) und ein IDML-Datenfeld hinzu; prüfe 3 mm Beschnitt und WCAG-AA-Kontrast.'
  );
  readonly lastAgentPlan = signal<AgentBriefPlanResponse | null>(null);

  // Export & OIDC PKCE state
  readonly exportFormat = signal<'idml' | 'json'>('idml');
  readonly copyFeedback = signal<string | null>(null);
  readonly oidcSession = signal<OidcSessionState | null>(null);

  // Computed live solver output
  readonly solverResult = computed(() =>
    this.api.runSolver(this.blocks(), this.rules(), this.activeAlgorithm(), this.solverSeed())
  );

  readonly filteredBlockLibrary = computed(() => {
    const q = this.blockSearchQuery().trim().toLowerCase();
    if (!q) return this.blockLibrary;
    return this.blockLibrary.filter(
      (b) => b.label.toLowerCase().includes(q) || b.shortTag.toLowerCase().includes(q)
    );
  });

  readonly selectedFrame = computed<PlacedDtpFrame | null>(() => {
    const id = this.selectedBlockId();
    if (!id) return null;
    return this.solverResult().frames.find((f) => f.block.id === id) ?? null;
  });

  // Semi-circular gauge dashoffset (arc length = 175.9)
  readonly scoreArcDashOffset = computed(() => {
    const score = this.solverResult().score;
    const circumference = 175.9;
    return Number((circumference * (1 - score / 100)).toFixed(2));
  });

  // SVG polyline points for heuristic convergence chart (viewBox 260 x 72)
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
    this.activeScenarioId.set(found.id);
    this.documentTitle.set(found.title);
    this.documentCode.set(found.documentCode);
    this.documentSector.set(found.sector);
    this.rules.set({ ...found.rules });
    this.blocks.set(this.cloneBlocks(found.blocks));
    this.selectedBlockId.set(found.blocks[1]?.id ?? found.blocks[0]?.id ?? null);
    this.lastAgentPlan.set(null);
    // Start Behörde stress-test in Naive Greedy so user sees violations & +30pt jump on Optimize!
    if (found.id === 'behoerde-merkblatt-audit') {
      this.activeAlgorithm.set('naive_greedy');
      this.activeTab.set('rules');
    } else {
      this.activeAlgorithm.set('simulated_annealing');
    }
    this.commandModalOpen.set(false);
  }

  setAlgorithm(algo: SolverAlgorithmId): void {
    this.activeAlgorithm.set(algo);
  }

  optimizeWithHeuristic(): void {
    this.activeAlgorithm.set('simulated_annealing');
    this.solverSeed.update((s) => s + 1);
    this.activeTab.set('rules');
  }

  addBlockFromLibrary(def: DtpBlockDefinition): void {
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

  selectFrame(blockId: string, ev?: Event): void {
    ev?.stopPropagation();
    this.selectedBlockId.set(blockId);
  }

  toggleSelectedColSpan(): void {
    const sel = this.selectedFrame();
    if (!sel) return;
    const nextSpan: 6 | 12 = sel.block.preferredColSpan === 6 ? 12 : 6;
    this.blocks.update((list) =>
      list.map((b) => (b.id === sel.block.id ? { ...b, preferredColSpan: nextSpan } : b))
    );
  }

  moveSelectedBlock(delta: -1 | 1): void {
    const selId = this.selectedBlockId();
    if (!selId) return;
    const list = this.blocks().slice();
    const idx = list.findIndex((b) => b.id === selId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    const tmp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = tmp;
    this.blocks.set(list);
  }

  removeSelectedBlock(): void {
    const selId = this.selectedBlockId();
    if (!selId || this.blocks().length <= 3) return;
    const next = this.blocks().filter((b) => b.id !== selId);
    this.blocks.set(next);
    this.selectedBlockId.set(next[0]?.id ?? null);
  }

  runAgentBrief(): void {
    const text = this.agentPrompt().trim();
    if (!text) return;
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
      this.rules.update((r) => ({
        ...r,
        marginSideMm: parsed,
        marginTopMm: parsed,
        marginBottomMm: parsed,
      }));
    } else if (field === 'bleedMm') {
      this.rules.update((r) => ({ ...r, bleedMm: parsed }));
    } else if (field === 'minContrastAa') {
      this.rules.update((r) => ({ ...r, minContrastAa: parsed }));
    }
  }

  toggleForbidOrphans(): void {
    this.rules.update((r) => ({ ...r, forbidOrphansWidows: !r.forbidOrphansWidows }));
  }

  stepZoom(delta: number): void {
    this.zoomPct.update((z) => Math.max(75, Math.min(125, z + delta)));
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

  // Exact percentage helpers mapping 210 x 297 mm ISO A4 onto responsive CSS percentages
  mmToPctX(mm: number): string {
    return ((mm / 210) * 100).toFixed(3) + '%';
  }

  mmToPctY(mm: number): string {
    return ((mm / 297) * 100).toFixed(3) + '%';
  }

  colGuideLeftPct(colIndex1Based: number): string {
    const r = this.rules();
    const contentW = 210 - r.marginSideMm * 2;
    const colW = (contentW - r.gutterMm * 11) / 12;
    const xMm = r.marginSideMm + (colIndex1Based - 1) * (colW + r.gutterMm);
    return this.mmToPctX(xMm);
  }

  colGuideWidthPct(): string {
    const r = this.rules();
    const contentW = 210 - r.marginSideMm * 2;
    const colW = (contentW - r.gutterMm * 11) / 12;
    return this.mmToPctX(colW);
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
