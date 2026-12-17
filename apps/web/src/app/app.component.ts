import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AgentBriefPlanResponse,
  AuditRunSummary,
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

interface FormatStateSnapshot {
  stylePreset: string;
  fontFamily: string;
  fontSizePt: string;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  bold: boolean;
  italic: boolean;
  underline: boolean;
  listMode: 'none' | 'bullet' | 'numbered';
}

interface EditorSnapshot {
  blocks: DtpContentBlock[];
  format: FormatStateSnapshot;
}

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
  readonly stylePresetOptions = ['Titel', 'Untertitel', 'Fließtext', 'Normzitat'] as const;
  readonly fontFamilyOptions = [
    { value: 'Georgia / Inter', label: 'Schriftart' },
    { value: 'Georgia Serif', label: 'Georgia Serif' },
    { value: 'Inter Grotesk', label: 'Inter Grotesk' },
  ] as const;
  readonly fontSizeOptions = ['12', '14', '18', '24'] as const;

  // Core document & solver state (Signals)
  readonly scenarioCatalog = signal<PresetScenario[]>(this.api.scenarios);
  readonly activeScenarioId = signal<string>(this.api.scenarios[0].id);
  readonly documentTitle = signal<string>(this.api.scenarios[0].title);
  readonly documentCode = signal<string>(this.api.scenarios[0].documentCode);
  readonly documentSector = signal<PresetScenario['sector']>(this.api.scenarios[0].sector);
  readonly documentVersion = signal<number>(this.api.scenarios[0].version ?? 1);
  readonly rules = signal<DesignRuleSet>({ ...this.api.scenarios[0].rules });
  readonly blocks = signal<DtpContentBlock[]>(this.cloneBlocks(this.api.scenarios[0].blocks));

  // Primary top-fold IDs pinned per scenario so extra inserted Titel/Absatz/Abbildung never hijack top fold
  readonly primaryHeroId = signal<string>('blk-fig');
  readonly primaryTitleId = signal<string>('blk-h1');
  readonly primaryLeadId = signal<string>('blk-lead');

  readonly activeAlgorithm = signal<SolverAlgorithmId>('simulated_annealing');
  readonly solverSeed = signal<number>(2027);
  readonly historyStack = signal<EditorSnapshot[]>([]);
  readonly redoStack = signal<EditorSnapshot[]>([]);
  private readonly liveSolverOverride = signal<SolverRunResult | null>(null);
  private solverReqSeq = 0;
  private sliderSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // Inspector 2-tab parity with Willy Leal ('options' = Opções, 'config' = Configurações)
  readonly activeTab = signal<InspectorTabId>('options');
  readonly configSection = signal<ConfigSectionId>('solver');
  readonly mobilePane = signal<MobileWorkspacePane>('canvas');
  readonly selectedBlockId = signal<string | null>(null);
  readonly activeRailSection = signal<'editor' | 'solver' | 'ki' | 'export'>('editor');

  // Command search & version history modal state
  readonly commandModalOpen = signal<boolean>(false);
  readonly modalMode = signal<'search' | 'versions'>('search');
  readonly modalSearchQuery = signal<string>('');
  readonly auditRunsHistory = signal<AuditRunSummary[]>([]);

  // Custom Tier 3 dropdown & toast feedback state
  readonly openFormatMenu = signal<'style' | 'font' | 'size' | null>(null);
  readonly statusToast = signal<string | null>(null);

  // HTML5 Drag-and-Drop state
  readonly draggingTile = signal<DtpBlockDefinition | null>(null);
  readonly isDropZoneOver = signal<boolean>(false);

  // Formatting ribbon state & DTP guides
  readonly selectedStylePreset = signal<string>('Titel');
  readonly selectedFontFamily = signal<string>('Georgia / Inter');
  readonly selectedFontSizePt = signal<string>('14');
  readonly textAlignMode = signal<'left' | 'center' | 'right' | 'justify'>('left');
  readonly boldActive = signal<boolean>(false);
  readonly italicActive = signal<boolean>(false);
  readonly underlineActive = signal<boolean>(false);
  readonly listMode = signal<'none' | 'bullet' | 'numbered'>('none');

  readonly showDtpGuides = signal<boolean>(false);
  readonly showBaseline4pt = signal<boolean>(false);

  // KI-Agenten-Pipeline state
  readonly agentPrompt = signal<string>(
    'Füge ein DIN-Normzitat (6 Spalten) und ein IDML-Datenfeld hinzu; prüfe 3 mm Beschnitt und WCAG-AA-Kontrast.'
  );
  readonly lastAgentPlan = signal<AgentBriefPlanResponse | null>(null);

  // Export & OIDC PKCE state
  readonly exportFormat = signal<'idml' | 'json'>('idml');
  readonly copyFeedback = signal<string | null>(null);
  readonly oidcSession = signal<OidcSessionState | null>(null);

  // RBAC computed guard: publikations_pruefer is read-only auditor
  readonly isReadOnlyRole = computed(
    () => this.oidcSession()?.roles[0] === 'publikations_pruefer'
  );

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

  readonly heroFrame = computed(() => {
    const pid = this.primaryHeroId();
    return (
      this.solverResult().frames.find((f) => f.block.id === pid) ??
      this.solverResult().frames.find((f) => f.block.kind === 'hero_figure') ??
      null
    );
  });

  readonly titleFrame = computed(() => {
    const pid = this.primaryTitleId();
    return (
      this.solverResult().frames.find((f) => f.block.id === pid) ??
      this.solverResult().frames.find((f) => f.block.kind === 'editorial_title') ??
      null
    );
  });

  readonly leadFrame = computed(() => {
    const pid = this.primaryLeadId();
    return (
      this.solverResult().frames.find((f) => f.block.id === pid) ??
      this.solverResult().frames.find((f) => f.block.kind === 'lead_paragraph') ??
      null
    );
  });

  readonly supplementaryFrames = computed(() => {
    const heroId = this.heroFrame()?.block.id;
    const titleId = this.titleFrame()?.block.id;
    const leadId = this.leadFrame()?.block.id;
    return this.solverResult().frames.filter(
      (f) => f.block.id !== heroId && f.block.id !== titleId && f.block.id !== leadId
    );
  });

  readonly leadParagraphSentences = computed<string[]>(() => {
    const body = this.leadFrame()?.block.body ?? '';
    const parts = body
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : [body];
  });

  readonly selectedFrame = computed<PlacedDtpFrame | null>(() => {
    const id = this.selectedBlockId();
    if (!id) return null;
    return this.solverResult().frames.find((f) => f.block.id === id) ?? null;
  });

  readonly activeFontLabel = computed(() => {
    const val = this.selectedFontFamily();
    return this.fontFamilyOptions.find((o) => o.value === val)?.label ?? 'Schriftart';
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

  readonly activeHeadlineStyleClass = computed<string>(() => {
    const p = this.selectedStylePreset();
    if (p === 'Untertitel') return 'preset-untertitel';
    if (p === 'Fließtext') return 'preset-fliesstext';
    if (p === 'Normzitat') return 'preset-normzitat';
    return '';
  });

  // Dynamic Satzrand visual feedback on desktop paper (null at default 16 mm -> preserves exact 56px locked CSS)
  readonly activePaperSidePaddingPx = computed<number | null>(() => {
    const marginMm = this.rules().marginSideMm;
    if (marginMm === 16) return null;
    return Math.round(56 + (marginMm - 16) * 3.5);
  });

  // Scenario-specific hero framing mood so switching scenarios differentiates the banner visibly
  readonly heroScenarioClass = computed<string>(() => {
    const id = this.activeScenarioId();
    if (id === 'behoerde-merkblatt-audit') return 'hero-tone-behoerde';
    if (id === 'verband-jahresbericht') return 'hero-tone-verband';
    return '';
  });

  readonly isTitleTargeted = computed(() => this.selectedBlockId() === this.titleFrame()?.block.id);

  readonly filteredScenarios = computed(() => {
    const q = this.modalSearchQuery().trim().toLowerCase();
    const list = this.scenarioCatalog();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q) ||
        s.documentCode.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q)
    );
  });

  readonly filteredBlockLibrary = computed(() => {
    const q = this.modalSearchQuery().trim().toLowerCase();
    if (!q) return [];
    return this.blockLibrary.filter(
      (b) => b.label.toLowerCase().includes(q) || b.shortTag.toLowerCase().includes(q)
    );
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

  @HostListener('window:click')
  closeMenusOnOutsideClick(): void {
    if (this.openFormatMenu() !== null) {
      this.openFormatMenu.set(null);
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleGlobalShortcut(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    const isEditable =
      tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);

    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      if (this.commandModalOpen() && this.modalMode() === 'search') {
        this.commandModalOpen.set(false);
      } else {
        this.openSearchModal();
      }
      return;
    }
    if (ev.key === 'Escape') {
      if (this.openFormatMenu() !== null) {
        this.openFormatMenu.set(null);
        return;
      }
      if (this.commandModalOpen()) {
        this.commandModalOpen.set(false);
        return;
      }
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

  openSearchModal(): void {
    this.modalMode.set('search');
    this.modalSearchQuery.set('');
    this.commandModalOpen.set(true);
  }

  async openVersionHistoryModal(): Promise<void> {
    this.modalMode.set('versions');
    this.commandModalOpen.set(true);
    const runs = await this.api.fetchAuditRuns(10);
    this.auditRunsHistory.set(runs);
  }

  openBellNotifications(): void {
    this.activeTab.set('config');
    this.configSection.set('solver');
    this.activeRailSection.set('solver');
    this.mobilePane.set('config');
    const violCount = this.solverResult().violations.length;
    this.showToast(
      violCount === 0
        ? `Regel-Audit bestanden: Score ${this.solverResult().score}/100 · 0 Befunde`
        : violCount === 1
        ? '1 offener Regel-Befund im Dokument-Editor angezeigt'
        : `${violCount} offene Regel-Befunde im Dokument-Editor angezeigt`
    );
  }

  openAvatarSession(): void {
    this.activeTab.set('config');
    this.configSection.set('export');
    this.activeRailSection.set('export');
    this.mobilePane.set('config');
    const s = this.oidcSession();
    if (s) {
      this.showToast(`OIDC PKCE (${s.pkceMethod}) aktiv · ${s.displayName} · Rolle: ${s.roles[0]}`);
    }
  }

  toggleFormatMenu(menu: 'style' | 'font' | 'size', ev: Event): void {
    ev.stopPropagation();
    this.openFormatMenu.update((cur) => (cur === menu ? null : menu));
  }

  selectStylePreset(preset: string, ev: Event): void {
    ev.stopPropagation();
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.selectedStylePreset.set(preset);
    this.openFormatMenu.set(null);
  }

  selectFontFamily(value: string, ev: Event): void {
    ev.stopPropagation();
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.selectedFontFamily.set(value);
    this.openFormatMenu.set(null);
  }

  selectFontSize(pt: string, ev: Event): void {
    ev.stopPropagation();
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.selectedFontSizePt.set(pt);
    this.openFormatMenu.set(null);
  }

  toggleBold(): void {
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.boldActive.update((v) => !v);
  }

  toggleItalic(): void {
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.italicActive.update((v) => !v);
  }

  toggleUnderline(): void {
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.underlineActive.update((v) => !v);
  }

  setTextAlign(mode: 'left' | 'center' | 'right' | 'justify'): void {
    if (!this.ensureWritable()) return;
    if (this.textAlignMode() === mode) return;
    this.pushUndoSnapshot();
    this.textAlignMode.set(mode);
  }

  toggleListMode(mode: 'bullet' | 'numbered'): void {
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.listMode.update((cur) => (cur === mode ? 'none' : mode));
  }

  onHeadlineBlur(ev: FocusEvent): void {
    const el = ev.target as HTMLElement | null;
    const text = el?.textContent?.trim();
    const tf = this.titleFrame();
    if (!text || !tf || text === tf.block.title) return;
    if (!this.ensureWritable()) {
      if (el) el.textContent = tf.block.title;
      return;
    }
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    this.blocks.update((list) =>
      list.map((b) => (b.id === tf.block.id ? { ...b, title: text } : b))
    );
    void this.syncSolverWithBackend();
  }

  onLeadBodyBlur(ev: FocusEvent): void {
    const el = ev.target as HTMLElement | null;
    const text = el?.textContent?.trim();
    const lf = this.leadFrame();
    if (!text || !lf || text === lf.block.body) return;
    if (!this.ensureWritable()) {
      if (el) el.textContent = lf.block.body;
      return;
    }
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    this.blocks.update((list) =>
      list.map((b) => (b.id === lf.block.id ? { ...b, body: text } : b))
    );
    void this.syncSolverWithBackend();
  }

  // HTML5 Drag & Drop handlers for right-panel tiles -> 'Hier ablegen' dropzone
  onTileDragStart(ev: DragEvent, def: DtpBlockDefinition): void {
    this.draggingTile.set(def);
    if (ev.dataTransfer) {
      ev.dataTransfer.effectAllowed = 'copy';
      ev.dataTransfer.setData('text/plain', def.label);
    }
  }

  onTileDragEnd(): void {
    this.draggingTile.set(null);
    this.isDropZoneOver.set(false);
  }

  onDropZoneDragOver(ev: DragEvent): void {
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = 'copy';
    }
    this.isDropZoneOver.set(true);
  }

  onDropZoneDragLeave(): void {
    this.isDropZoneOver.set(false);
  }

  onDropZoneDrop(ev: DragEvent): void {
    ev.preventDefault();
    this.isDropZoneOver.set(false);
    const dragged = this.draggingTile();
    this.draggingTile.set(null);
    if (dragged) {
      this.addBlockFromLibrary(dragged);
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
    const cloned = this.cloneBlocks(found.blocks);
    this.blocks.set(cloned);
    this.pinPrimaryIds(cloned);
    this.selectedBlockId.set(null);
    this.lastAgentPlan.set(null);
    this.listMode.set('none');
    if (found.id === 'behoerde-merkblatt-audit') {
      this.activeAlgorithm.set('naive_greedy');
      this.activeTab.set('config');
      this.configSection.set('solver');
      this.activeRailSection.set('solver');
      this.showDtpGuides.set(true);
    } else {
      this.activeAlgorithm.set('simulated_annealing');
      this.activeRailSection.set('editor');
    }
    this.commandModalOpen.set(false);
    this.scrollCanvasToTop();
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
    const cloned = this.cloneBlocks(found.blocks);
    this.blocks.set(cloned);
    this.pinPrimaryIds(cloned);
    this.selectedBlockId.set(null);
    this.lastAgentPlan.set(null);
    this.activeAlgorithm.set('simulated_annealing');
    this.activeTab.set('options');
    this.activeRailSection.set('editor');
    this.showDtpGuides.set(false);
    this.showBaseline4pt.set(false);
    this.selectedStylePreset.set('Titel');
    this.selectedFontFamily.set('Georgia / Inter');
    this.selectedFontSizePt.set('14');
    this.textAlignMode.set('left');
    this.boldActive.set(false);
    this.italicActive.set(false);
    this.underlineActive.set(false);
    this.listMode.set('none');
    this.scrollCanvasToTop();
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
    this.activeRailSection.set('solver');
    this.mobilePane.set('config');
    void this.syncSolverWithBackend();
    void this.persistCurrentDocument();
  }

  openCodeExport(): void {
    this.activeTab.set('config');
    this.configSection.set('export');
    this.activeRailSection.set('export');
    this.mobilePane.set('config');
  }

  openKiSection(): void {
    this.activeTab.set('config');
    this.configSection.set('ki');
    this.activeRailSection.set('ki');
    this.mobilePane.set('config');
  }

  addBlockFromLibrary(def: DtpBlockDefinition): void {
    if (!this.ensureWritable()) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    const current = this.blocks().slice();

    // Prevent duplicate footer overflow violation: update & select existing imprint_footer cleanly
    if (def.kind === 'imprint_footer') {
      const existingFoot = current.find((b) => b.kind === 'imprint_footer');
      if (existingFoot) {
        this.selectedBlockId.set(existingFoot.id);
        this.showToast('Bestehende Fußzeile fokussiert (keine doppelte Fußzeile)');
        return;
      }
    }

    const created = this.api.createBlockFromDefinition(def, current.length + 1);
    // Insert RIGHT AT the 'Hier ablegen' drop zone (immediately after the primary lead paragraph!)
    const leadIdx = current.findIndex((b) => b.id === this.primaryLeadId());
    if (leadIdx >= 0) {
      current.splice(leadIdx + 1, 0, created);
    } else {
      const footerIdx = current.findIndex((b) => b.kind === 'imprint_footer');
      if (footerIdx >= 0) current.splice(footerIdx, 0, created);
      else current.push(created);
    }
    this.blocks.set(current);
    this.selectedBlockId.set(created.id);
    this.commandModalOpen.set(false);
    this.scrollCanvasToTop();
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
    this.redoStack.update((r) => [...r, this.captureSnapshot()]);
    this.historyStack.set(hist.slice(0, -1));
    this.restoreSnapshot(prev);
    void this.syncSolverWithBackend();
  }

  redo(): void {
    const rd = this.redoStack();
    if (rd.length === 0) return;
    const next = rd[rd.length - 1];
    this.liveSolverOverride.set(null);
    this.historyStack.update((h) => [...h, this.captureSnapshot()]);
    this.redoStack.set(rd.slice(0, -1));
    this.restoreSnapshot(next);
    void this.syncSolverWithBackend();
  }

  selectFrame(blockId: string, ev?: Event): void {
    ev?.stopPropagation();
    this.selectedBlockId.update((cur) => (cur === blockId ? null : blockId));
  }

  removeSelectedBlock(): void {
    if (!this.ensureWritable()) return;
    const selId = this.selectedBlockId();
    if (!selId || this.blocks().length <= 4) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    this.blocks.update((list) => list.filter((b) => b.id !== selId));
    this.selectedBlockId.set(null);
    void this.syncSolverWithBackend();
  }

  runAgentBrief(): void {
    if (!this.ensureWritable()) return;
    const text = this.agentPrompt().trim();
    if (!text) return;
    this.pushUndoSnapshot();
    this.liveSolverOverride.set(null);
    const snapshotBlocks = this.cloneBlocks(this.blocks());
    const snapshotRules = { ...this.rules() };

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
    if (violation.fixKey !== 'run_annealing' && !this.ensureWritable()) return;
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
              ? {
                  ...b,
                  contrastRatio: 7.2,
                  title: b.title.replace('(3,4:1)', '(7,2:1 · korrigiert)'),
                  body: b.body.replace(
                    'unterschreitet im Rohentwurf den Mindestkontrast von 4,5:1 und kann per KI-Auto-Repair korrigiert werden.',
                    'erfüllt nach KI-Auto-Repair ein Kontrastverhältnis von 7,2:1 (BITV 2.0 / WCAG AAA).'
                  ),
                }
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
          list.map((b) =>
            b.hasOrphanLine
              ? {
                  ...b,
                  hasOrphanLine: false,
                  body: b.body.replace(
                    'als unzulässiges Hurenkind und wird von der Regel-Engine sofort gemeldet.',
                    'als unzulässiges Hurenkind — Umbruch und Laufweite wurden regelkonform harmonisiert.'
                  ),
                }
              : b
          )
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
    this.showToast(
      role === 'publikations_pruefer'
        ? 'Rolle gewechselt: Prüfer (Nur Lesen, Audit & Export)'
        : 'Rolle gewechselt: DTP-Engineer (Vollzugriff)'
    );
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
    this.showToast(`${this.documentCode().toLowerCase()}.${ext} exportiert`);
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
      this.showToast(`DIN-A4-PDF (${this.documentCode().toLowerCase()}.pdf) erstellt & geladen`);
      return;
    }
    this.showToast('Druckvorschau (DIN A4) geöffnet');
    window.print();
  }

  private ensureWritable(): boolean {
    if (this.isReadOnlyRole()) {
      this.showToast('Prüfer-Rolle (Nur Lesen): Bearbeitung erfordert Rolle DTP-Engineer');
      return false;
    }
    return true;
  }

  private showToast(message: string): void {
    this.statusToast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.statusToast.set(null);
      this.toastTimer = null;
    }, 3200);
  }

  private pinPrimaryIds(list: DtpContentBlock[]): void {
    this.primaryHeroId.set(list.find((b) => b.kind === 'hero_figure')?.id ?? '');
    this.primaryTitleId.set(list.find((b) => b.kind === 'editorial_title')?.id ?? '');
    this.primaryLeadId.set(list.find((b) => b.kind === 'lead_paragraph')?.id ?? '');
  }

  private captureSnapshot(): EditorSnapshot {
    return {
      blocks: this.cloneBlocks(this.blocks()),
      format: {
        stylePreset: this.selectedStylePreset(),
        fontFamily: this.selectedFontFamily(),
        fontSizePt: this.selectedFontSizePt(),
        textAlign: this.textAlignMode(),
        bold: this.boldActive(),
        italic: this.italicActive(),
        underline: this.underlineActive(),
        listMode: this.listMode(),
      },
    };
  }

  private restoreSnapshot(snap: EditorSnapshot): void {
    this.blocks.set(this.cloneBlocks(snap.blocks));
    this.selectedStylePreset.set(snap.format.stylePreset);
    this.selectedFontFamily.set(snap.format.fontFamily);
    this.selectedFontSizePt.set(snap.format.fontSizePt);
    this.textAlignMode.set(snap.format.textAlign);
    this.boldActive.set(snap.format.bold);
    this.italicActive.set(snap.format.italic);
    this.underlineActive.set(snap.format.underline);
    this.listMode.set(snap.format.listMode);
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
    this.historyStack.update((h) => [...h.slice(-18), this.captureSnapshot()]);
    this.redoStack.set([]);
  }

  private scrollCanvasToTop(): void {
    if (typeof document === 'undefined') return;
    const pasteboard = document.querySelector('.pasteboard-area');
    if (pasteboard) {
      pasteboard.scrollTop = 0;
    }
  }

  private scoreToChartY(score: number): number {
    // Dedicated chart plot band y: 26..68 so the polyline NEVER collides with the top legend text (y: 13)
    const clamped = Math.max(20, Math.min(100, score));
    return Number((68 - ((clamped - 20) / 80) * 42).toFixed(1));
  }

  private cloneBlocks(src: DtpContentBlock[]): DtpContentBlock[] {
    return src.map((b) => ({
      ...b,
      tableHeaders: b.tableHeaders ? ([...b.tableHeaders] as [string, string, string]) : undefined,
      tableRows: b.tableRows ? b.tableRows.map((r) => ({ ...r })) : undefined,
      metrics: b.metrics ? b.metrics.map((m) => ({ ...m })) : undefined,
    }));
  }
}
