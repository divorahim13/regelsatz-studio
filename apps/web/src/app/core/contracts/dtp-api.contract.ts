/**
 * RegelSatz Studio — Locked Frontend <-> Backend Microservices API Contract
 * Downstream services:
 *   - NestJS Gateway (:4100): OAuth 2.0 / OIDC (PKCE S256), PostgreSQL Prisma persistence, audit log
 *   - FastAPI Solver (:8100): DTP Design-Rule Engine, Heuristic Solvers, KI-Agenten-Pipeline, IDML/PDF export
 */

export type SolverAlgorithmId = 'naive_greedy' | 'beam_search' | 'simulated_annealing';

export type InspectorTabId = 'options' | 'config';

export type ConfigSectionId = 'solver' | 'ki' | 'export';

export type MobileWorkspacePane = 'canvas' | 'options' | 'config';

export type DtpBlockKind =
  | 'header_meta'
  | 'hero_figure'
  | 'editorial_title'
  | 'lead_paragraph'
  | 'info_callout'
  | 'data_table'
  | 'metric_row'
  | 'two_col_body'
  | 'quote_block'
  | 'divider_rule'
  | 'imprint_footer'
  | 'idml_slot';

export interface DtpBlockDefinition {
  kind: DtpBlockKind;
  label: string;
  shortTag: string;
  defaultColSpan: 6 | 12;
  minHeightMm: number;
}

export interface DtpContentBlock {
  id: string;
  kind: DtpBlockKind;
  title: string;
  eyebrow?: string;
  body: string;
  secondaryBody?: string;
  tableHeaders?: [string, string, string];
  tableRows?: Array<{ col1: string; col2: string; col3: string }>;
  metrics?: Array<{ value: string; label: string }>;
  preferredColSpan: 4 | 6 | 8 | 12;
  baseHeightMm: number;
  fontPt: number;
  contrastRatio: number;
  imageDpi?: number;
  keepWithNext?: boolean;
  hasOrphanLine?: boolean;
  accentHex?: string;
}

export interface DesignRuleSet {
  pageWidthMm: 210;
  pageHeightMm: 297;
  marginTopMm: number;
  marginSideMm: number;
  marginBottomMm: number;
  bleedMm: number;
  columns: 12;
  gutterMm: number;
  baselineStepPt: 4;
  minFontPt: number;
  maxCharsPerLine: number;
  minContrastAa: number;
  minImageDpi: number;
  forbidOrphansWidows: boolean;
  targetWhitespaceMinPct: number;
  targetWhitespaceMaxPct: number;
}

export interface PlacedDtpFrame {
  block: DtpContentBlock;
  orderIndex: number;
  colStart: number; // 1..12
  colSpan: number;  // 1..12
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  charsPerLineEst: number;
  violatedRuleCodes: string[];
}

export interface RuleViolation {
  ruleCode: string;
  title: string;
  category: 'Typografie' | 'Geometrie' | 'WCAG & Farbe' | 'Druck & DPI' | 'Satzfluss';
  severity: 'hard' | 'soft';
  measured: string;
  target: string;
  blockId?: string;
  penalty: number;
  fixKey?: 'fix_contrast' | 'fix_dpi' | 'fix_orphans' | 'fix_margins' | 'run_annealing';
  fixLabel?: string;
}

export interface SolverTrajectoryPoint {
  iteration: number;
  score: number;
  energy: number;
  temperature: number;
}

export interface SolverRunResult {
  algorithm: SolverAlgorithmId;
  algorithmLabel: string;
  seed: number;
  iterations: number;
  durationMs: number;
  score: number;
  baselineGreedyScore: number;
  deltaVsGreedy: number;
  whitespacePct: number;
  visualBalancePct: number;
  usedHeightMm: number;
  maxContentHeightMm: number;
  overflowMm: number;
  hardViolationCount: number;
  softViolationCount: number;
  frames: PlacedDtpFrame[];
  violations: RuleViolation[];
  trajectory: SolverTrajectoryPoint[];
  layoutChecksum: string;
}

export interface AgentPipelineStep {
  stage: '1 · Brief-Parser' | '2 · Regel- & Block-Synthese' | '3 · Kritik & Auto-Repair';
  status: 'done';
  latencyMs: number;
  summary: string;
  structuredOutput: string;
}

export interface AgentBriefPlanResponse {
  prompt: string;
  addedBlocksCount: number;
  updatedRuleSummary: string;
  steps: AgentPipelineStep[];
}

export interface OidcSessionState {
  authenticated: boolean;
  issuer: string;
  subject: string;
  displayName: string;
  organization: string;
  roles: string[];
  scope: string;
  pkceMethod: 'S256';
  codeVerifierPreview: string;
  codeChallengeS256: string;
  expiresAtIso: string;
  jwtPreview: string;
  accessToken?: string;
  backendMode?: 'live' | 'offline-fallback';
}

export interface AuditRunSummary {
  id: string;
  document_code: string;
  algorithm: string;
  score: number;
  delta_vs_greedy: number;
  hard_violations: number;
  layout_checksum: string;
  actor_sub: string;
  created_at: string;
}

export interface PresetScenario {
  id: string;
  title: string;
  sector: 'Hochschule' | 'Behörde' | 'Verband';
  subtitle: string;
  documentCode: string;
  version?: number;
  rules: DesignRuleSet;
  blocks: DtpContentBlock[];
}
