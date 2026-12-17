import { z } from 'zod';

export const tableRowSchema = z.object({
  col1: z.string().min(1).max(240),
  col2: z.string().min(1).max(240),
  col3: z.string().min(1).max(240),
});

export const metricItemSchema = z.object({
  value: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
});

export const dtpBlockSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: z.enum([
    'header_meta',
    'hero_figure',
    'editorial_title',
    'lead_paragraph',
    'info_callout',
    'data_table',
    'metric_row',
    'two_col_body',
    'quote_block',
    'divider_rule',
    'imprint_footer',
    'idml_slot',
  ]),
  title: z.string().min(1).max(300),
  eyebrow: z.string().max(160).nullish(),
  body: z.string().max(6000).default(''),
  secondaryBody: z.string().max(6000).nullish(),
  tableHeaders: z.array(z.string().min(1).max(120)).length(3).nullish(),
  tableRows: z.array(tableRowSchema).max(60).nullish(),
  metrics: z.array(metricItemSchema).max(12).nullish(),
  preferredColSpan: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(12)]).default(12),
  baseHeightMm: z.number().min(4).max(260),
  fontPt: z.number().min(5).max(72),
  contrastRatio: z.number().min(1).max(21),
  imageDpi: z.number().min(36).max(2400).nullish(),
  keepWithNext: z.boolean().nullish(),
  hasOrphanLine: z.boolean().nullish(),
  accentHex: z.string().max(16).nullish(),
});

export const designRuleSetSchema = z.object({
  pageWidthMm: z.literal(210).default(210),
  pageHeightMm: z.literal(297).default(297),
  marginTopMm: z.number().min(8).max(45).default(16),
  marginSideMm: z.number().min(8).max(45).default(16),
  marginBottomMm: z.number().min(8).max(45).default(16),
  bleedMm: z.number().min(0).max(12).default(3),
  columns: z.literal(12).default(12),
  gutterMm: z.number().min(1).max(10).default(4),
  baselineStepPt: z.literal(4).default(4),
  minFontPt: z.number().min(6).max(18).default(8.5),
  maxCharsPerLine: z.number().int().min(35).max(120).default(74),
  minContrastAa: z.number().min(3).max(21).default(4.5),
  minImageDpi: z.number().int().min(72).max(1200).default(300),
  forbidOrphansWidows: z.boolean().default(true),
  targetWhitespaceMinPct: z.number().min(5).max(60).default(18),
  targetWhitespaceMaxPct: z.number().min(15).max(80).default(34),
});

export const solverOptimizeDtoSchema = z.object({
  documentCode: z.string().min(1).max(80).optional(),
  blocks: z.array(dtpBlockSchema).max(64),
  rules: designRuleSetSchema,
  algorithm: z.enum(['naive_greedy', 'beam_search', 'simulated_annealing']).default('simulated_annealing'),
  seed: z.number().int().min(0).max(2_147_483_647).default(2027),
});

export const agentPlanDtoSchema = z.object({
  documentCode: z.string().min(1).max(80).optional(),
  prompt: z.string().trim().min(1).max(2000),
  blocks: z.array(dtpBlockSchema).max(64),
  rules: designRuleSetSchema,
  seed: z.number().int().min(0).max(2_147_483_647).default(2027),
});

export const updateDocumentDtoSchema = z.object({
  title: z.string().trim().min(1).max(300),
  rules: designRuleSetSchema,
  blocks: z.array(dtpBlockSchema).max(64),
  expectedVersion: z.number().int().min(1),
});

export const exportDtoSchema = z.object({
  documentTitle: z.string().min(1).max(300),
  documentCode: z.string().min(1).max(80),
  rules: designRuleSetSchema,
  result: z.record(z.string(), z.unknown()),
});
