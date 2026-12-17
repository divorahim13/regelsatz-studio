"""Strict Pydantic v2 schemas mirroring apps/web/src/app/core/contracts/dtp-api.contract.ts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SolverAlgorithmId = Literal["naive_greedy", "beam_search", "simulated_annealing"]

DtpBlockKind = Literal[
    "header_meta",
    "hero_figure",
    "editorial_title",
    "lead_paragraph",
    "info_callout",
    "data_table",
    "metric_row",
    "two_col_body",
    "quote_block",
    "divider_rule",
    "imprint_footer",
    "idml_slot",
]

RuleCategory = Literal["Typografie", "Geometrie", "WCAG & Farbe", "Druck & DPI", "Satzfluss"]
RuleSeverity = Literal["hard", "soft"]
RuleFixKey = Literal["fix_contrast", "fix_dpi", "fix_orphans", "fix_margins", "run_annealing"]


class TableRowItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    col1: str = Field(..., min_length=1, max_length=240)
    col2: str = Field(..., min_length=1, max_length=240)
    col3: str = Field(..., min_length=1, max_length=240)


class MetricItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    value: str = Field(..., min_length=1, max_length=64)
    label: str = Field(..., min_length=1, max_length=120)


class DtpContentBlock(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(..., min_length=1, max_length=80)
    kind: DtpBlockKind
    title: str = Field(..., min_length=1, max_length=300)
    eyebrow: str | None = Field(default=None, max_length=160)
    body: str = Field(default="", max_length=6000)
    secondaryBody: str | None = Field(default=None, max_length=6000)
    tableHeaders: list[str] | None = Field(default=None, min_length=3, max_length=3)
    tableRows: list[TableRowItem] | None = Field(default=None, max_length=60)
    metrics: list[MetricItem] | None = Field(default=None, max_length=12)
    preferredColSpan: Literal[4, 6, 8, 12] = 12
    baseHeightMm: float = Field(..., ge=4.0, le=260.0)
    fontPt: float = Field(..., ge=5.0, le=72.0)
    contrastRatio: float = Field(..., ge=1.0, le=21.0)
    imageDpi: float | None = Field(default=None, ge=36.0, le=2400.0)
    keepWithNext: bool | None = None
    hasOrphanLine: bool | None = None
    accentHex: str | None = Field(default=None, max_length=16)

    @field_validator("id")
    @classmethod
    def validate_id_chars(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Block id must not be blank")
        return cleaned


class DesignRuleSet(BaseModel):
    model_config = ConfigDict(extra="ignore")

    pageWidthMm: Literal[210] = 210
    pageHeightMm: Literal[297] = 297
    marginTopMm: float = Field(default=16.0, ge=8.0, le=45.0)
    marginSideMm: float = Field(default=16.0, ge=8.0, le=45.0)
    marginBottomMm: float = Field(default=16.0, ge=8.0, le=45.0)
    bleedMm: float = Field(default=3.0, ge=0.0, le=12.0)
    columns: Literal[12] = 12
    gutterMm: float = Field(default=4.0, ge=1.0, le=10.0)
    baselineStepPt: Literal[4] = 4
    minFontPt: float = Field(default=8.5, ge=6.0, le=18.0)
    maxCharsPerLine: int = Field(default=74, ge=35, le=120)
    minContrastAa: float = Field(default=4.5, ge=3.0, le=21.0)
    minImageDpi: int = Field(default=300, ge=72, le=1200)
    forbidOrphansWidows: bool = True
    targetWhitespaceMinPct: float = Field(default=18.0, ge=5.0, le=60.0)
    targetWhitespaceMaxPct: float = Field(default=34.0, ge=15.0, le=80.0)


class PlacedDtpFrame(BaseModel):
    block: DtpContentBlock
    orderIndex: int = Field(..., ge=1)
    colStart: int = Field(..., ge=1, le=12)
    colSpan: int = Field(..., ge=1, le=12)
    xMm: float
    yMm: float
    wMm: float
    hMm: float
    charsPerLineEst: int = Field(..., ge=1)
    violatedRuleCodes: list[str]


class RuleViolation(BaseModel):
    ruleCode: str
    title: str
    category: RuleCategory
    severity: RuleSeverity
    measured: str
    target: str
    blockId: str | None = None
    penalty: int = Field(..., ge=0)
    fixKey: RuleFixKey | None = None
    fixLabel: str | None = None


class SolverTrajectoryPoint(BaseModel):
    iteration: int = Field(..., ge=0)
    score: int = Field(..., ge=0, le=100)
    energy: float
    temperature: float


class SolverOptimizeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    blocks: list[DtpContentBlock] = Field(..., max_length=64)
    rules: DesignRuleSet
    algorithm: SolverAlgorithmId = "simulated_annealing"
    seed: int = Field(default=2027, ge=0, le=2_147_483_647)


class SolverRunResult(BaseModel):
    algorithm: SolverAlgorithmId
    algorithmLabel: str
    seed: int
    iterations: int
    durationMs: int
    score: int = Field(..., ge=0, le=100)
    baselineGreedyScore: int = Field(..., ge=0, le=100)
    deltaVsGreedy: int
    whitespacePct: float
    visualBalancePct: float
    usedHeightMm: float
    maxContentHeightMm: float
    overflowMm: float
    hardViolationCount: int
    softViolationCount: int
    frames: list[PlacedDtpFrame]
    violations: list[RuleViolation]
    trajectory: list[SolverTrajectoryPoint]
    layoutChecksum: str


class AgentPipelineStep(BaseModel):
    stage: Literal[
        "1 · Brief-Parser",
        "2 · Regel- & Block-Synthese",
        "3 · Kritik & Auto-Repair",
    ]
    status: Literal["done"] = "done"
    latencyMs: int = Field(..., ge=0)
    summary: str
    structuredOutput: str


class AgentBriefPlanResponse(BaseModel):
    prompt: str
    addedBlocksCount: int = Field(..., ge=0)
    updatedRuleSummary: str
    steps: list[AgentPipelineStep]


class AgentPlanRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(..., min_length=1, max_length=2000)
    blocks: list[DtpContentBlock] = Field(..., max_length=64)
    rules: DesignRuleSet
    seed: int = Field(default=2027, ge=0, le=2_147_483_647)


class AgentPlanFullResponse(BaseModel):
    blocks: list[DtpContentBlock]
    rules: DesignRuleSet
    plan: AgentBriefPlanResponse
    piiRedactionsCount: int = Field(default=0, ge=0)
    sanitizedPrompt: str
    verifiedSolverResult: SolverRunResult


class ExportRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    documentTitle: str = Field(..., min_length=1, max_length=300)
    documentCode: str = Field(..., min_length=1, max_length=80)
    rules: DesignRuleSet
    result: SolverRunResult
