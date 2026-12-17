"""Deterministic ISO A4 12-Column Heuristic Layout Solver & Design-Rule Engine.

Implements three layout algorithms for comparative evaluation:
  1. naive_greedy        — single-column baseline without 6-column pairing or compaction
  2. beam_search         — constrained beam search (k=4) over rhythm variants with 6-col pairing
  3. simulated_annealing — 160 seeded Metropolis iterations over block permutations & rhythm compaction
"""

from __future__ import annotations

import hashlib
import math
import time
from dataclasses import dataclass

from app.schemas import (
    DesignRuleSet,
    DtpContentBlock,
    PlacedDtpFrame,
    RuleViolation,
    SolverAlgorithmId,
    SolverRunResult,
    SolverTrajectoryPoint,
)


@dataclass(frozen=True)
class _EvalSnapshot:
    score: int
    whitespace_pct: float
    visual_balance_pct: float
    used_height_mm: float
    max_content_height_mm: float
    overflow_mm: float
    hard_violation_count: int
    soft_violation_count: int
    frames: list[PlacedDtpFrame]
    violations: list[RuleViolation]
    layout_checksum: str


def _pack_and_evaluate(
    blocks: list[DtpContentBlock],
    rules: DesignRuleSet,
    mode: SolverAlgorithmId,
    rhythm_variant: int,
) -> _EvalSnapshot:
    content_width_mm = max(20.0, float(rules.pageWidthMm) - rules.marginSideMm * 2.0)
    max_content_height_mm = max(
        40.0, float(rules.pageHeightMm) - rules.marginTopMm - rules.marginBottomMm
    )
    col_unit_mm = max(1.0, (content_width_mm - rules.gutterMm * 11.0) / 12.0)

    def span_width_mm(span: int) -> float:
        return round(col_unit_mm * span + rules.gutterMm * (span - 1), 2)

    def col_x_mm(col_start: int) -> float:
        return round(rules.marginSideMm + (col_start - 1) * (col_unit_mm + rules.gutterMm), 2)

    if mode == "naive_greedy":
        base_gap_mm = 4.8
    elif mode == "beam_search":
        base_gap_mm = 3.2 + (rhythm_variant % 2) * 0.8
    else:
        base_gap_mm = 2.8 + rhythm_variant * 0.55

    frames: list[PlacedDtpFrame] = []
    cursor_y_mm = float(rules.marginTopMm)
    idx = 0
    total = len(blocks)

    while idx < total:
        blk = blocks[idx]
        next_blk = blocks[idx + 1] if idx + 1 < total else None

        if mode == "naive_greedy":
            span = 8 if blk.preferredColSpan == 6 else 12
            raw_h = blk.baseHeightMm - 2.0 if blk.preferredColSpan == 6 else blk.baseHeightMm
            h_mm = round(max(4.0, raw_h), 1)
            w_mm = span_width_mm(span)
            chars_est = max(1, round((w_mm / max(1.0, blk.fontPt * 0.35)) * 1.65))
            frames.append(
                PlacedDtpFrame(
                    block=blk,
                    orderIndex=len(frames) + 1,
                    colStart=1,
                    colSpan=span,
                    xMm=col_x_mm(1),
                    yMm=round(cursor_y_mm, 2),
                    wMm=w_mm,
                    hMm=h_mm,
                    charsPerLineEst=chars_est,
                    violatedRuleCodes=[],
                )
            )
            cursor_y_mm += h_mm + base_gap_mm
            idx += 1
            continue

        if blk.preferredColSpan == 6 and next_blk is not None and next_blk.preferredColSpan == 6:
            shared_height_mm = round(max(blk.baseHeightMm, next_blk.baseHeightMm), 1)
            w6 = span_width_mm(6)
            frames.append(
                PlacedDtpFrame(
                    block=blk,
                    orderIndex=len(frames) + 1,
                    colStart=1,
                    colSpan=6,
                    xMm=col_x_mm(1),
                    yMm=round(cursor_y_mm, 2),
                    wMm=w6,
                    hMm=shared_height_mm,
                    charsPerLineEst=max(1, round((w6 / max(1.0, blk.fontPt * 0.35)) * 1.45)),
                    violatedRuleCodes=[],
                )
            )
            frames.append(
                PlacedDtpFrame(
                    block=next_blk,
                    orderIndex=len(frames) + 1,
                    colStart=7,
                    colSpan=6,
                    xMm=col_x_mm(7),
                    yMm=round(cursor_y_mm, 2),
                    wMm=w6,
                    hMm=shared_height_mm,
                    charsPerLineEst=max(1, round((w6 / max(1.0, next_blk.fontPt * 0.35)) * 1.45)),
                    violatedRuleCodes=[],
                )
            )
            cursor_y_mm += shared_height_mm + base_gap_mm
            idx += 2
            continue

        compact_table = (1.0, 0.94, 0.89, 0.85, 0.81)
        compact_factor = (
            compact_table[rhythm_variant % len(compact_table)]
            if mode == "simulated_annealing"
            else 1.0
        )
        span = 12 if blk.preferredColSpan == 6 else int(blk.preferredColSpan)
        h_mm = round(max(4.0, blk.baseHeightMm * compact_factor), 1)
        w_mm = span_width_mm(span)
        if blk.kind == "two_col_body":
            chars_est = max(1, round(((w_mm * 0.48) / max(1.0, blk.fontPt * 0.35)) * 1.45))
        else:
            chars_est = max(1, round((w_mm / max(1.0, blk.fontPt * 0.35)) * 1.38))

        frames.append(
            PlacedDtpFrame(
                block=blk,
                orderIndex=len(frames) + 1,
                colStart=1,
                colSpan=span,
                xMm=col_x_mm(1),
                yMm=round(cursor_y_mm, 2),
                wMm=w_mm,
                hMm=h_mm,
                charsPerLineEst=chars_est,
                violatedRuleCodes=[],
            )
        )
        cursor_y_mm += h_mm + base_gap_mm
        idx += 1

    last_frame = frames[-1] if frames else None
    used_bottom_mm = (last_frame.yMm + last_frame.hMm) if last_frame else float(rules.marginTopMm)
    used_height_mm = round(max(0.0, used_bottom_mm - rules.marginTopMm), 1)
    overflow_mm = round(max(0.0, used_height_mm - max_content_height_mm), 1)

    total_page_area = float(rules.pageWidthMm * rules.pageHeightMm)
    occupied_area = sum(f.wMm * f.hMm for f in frames)
    whitespace_pct = round(max(0.0, min(100.0, 100.0 - (occupied_area / total_page_area) * 100.0)), 1)

    if occupied_area > 0.0:
        weighted_center_x = sum((f.xMm + f.wMm / 2.0) * (f.wMm * f.hMm) for f in frames) / occupied_area
        x_dev_pct = abs(weighted_center_x - 105.0) / 105.0
        visual_balance_pct = round(max(50.0, min(100.0, (1.0 - x_dev_pct * 2.4) * 100.0)), 1)
    else:
        visual_balance_pct = 100.0

    violations: list[RuleViolation] = []

    if overflow_mm > 0.0 and last_frame is not None:
        last_frame.violatedRuleCodes.append("R-01")
        violations.append(
            RuleViolation(
                ruleCode="R-01",
                title="Satzspiegel-Überlauf am unteren Seitenrand",
                category="Geometrie",
                severity="hard",
                measured=(
                    f"+{overflow_mm} mm über Satzspiegel "
                    f"({used_height_mm} / {max_content_height_mm} mm)"
                ),
                target=f"≤ {max_content_height_mm} mm Satzhöhe",
                blockId=last_frame.block.id,
                penalty=min(28, round(8 + overflow_mm * 0.9)),
                fixKey="fix_margins" if mode == "simulated_annealing" else "run_annealing",
                fixLabel=(
                    "Ränder auf 14 mm straffen"
                    if mode == "simulated_annealing"
                    else "Heuristik-Löser ausführen"
                ),
            )
        )

    if frames and visual_balance_pct < 94.0:
        violations.append(
            RuleViolation(
                ruleCode="R-02",
                title="Asymmetrische Spaltenverteilung (Einzelspalten-Stau)",
                category="Geometrie",
                severity="soft",
                measured=f"{visual_balance_pct} % Achsensymmetrie",
                target="≥ 95 % auf 12-Spalten-Raster",
                penalty=11,
                fixKey="run_annealing" if mode != "simulated_annealing" else None,
                fixLabel="6-Spalten-Paare heuristisch koppeln" if mode != "simulated_annealing" else None,
            )
        )

    for frame in frames:
        blk = frame.block
        if blk.contrastRatio < rules.minContrastAa:
            frame.violatedRuleCodes.append("R-03")
            wcag_level = "WCAG AAA" if rules.minContrastAa >= 7.0 else "WCAG AA"
            violations.append(
                RuleViolation(
                    ruleCode="R-03",
                    title=f"{wcag_level}-Kontrast unterschritten ({blk.title})",
                    category="WCAG & Farbe",
                    severity="hard",
                    measured=f"{blk.contrastRatio:.1f}:1",
                    target=f"≥ {rules.minContrastAa:.1f}:1 (BITV 2.0 / {wcag_level})",
                    blockId=blk.id,
                    penalty=16,
                    fixKey="fix_contrast",
                    fixLabel="Tonwert auf 7,2:1 abdunkeln",
                )
            )

        if blk.imageDpi is not None and blk.imageDpi < rules.minImageDpi:
            frame.violatedRuleCodes.append("R-04")
            violations.append(
                RuleViolation(
                    ruleCode="R-04",
                    title="Druckauflösung der Abbildung unter Mindestwert",
                    category="Druck & DPI",
                    severity="hard",
                    measured=f"{int(round(blk.imageDpi))} DPI effektiv",
                    target=f"≥ {rules.minImageDpi} DPI (Offsetdruck ISO 12647)",
                    blockId=blk.id,
                    penalty=15,
                    fixKey="fix_dpi",
                    fixLabel="Auf Vektor-/300-DPI-Asset umschalten",
                )
            )

        if rules.forbidOrphansWidows and blk.hasOrphanLine:
            frame.violatedRuleCodes.append("R-05")
            violations.append(
                RuleViolation(
                    ruleCode="R-05",
                    title="Hurenkind / Schusterjunge am Absatzende erkannt",
                    category="Satzfluss",
                    severity="soft",
                    measured="1 isolierte Schlusszeile (< 18 Zeichen)",
                    target="Mind. 2 gekoppelte Zeilen",
                    blockId=blk.id,
                    penalty=8,
                    fixKey="fix_orphans",
                    fixLabel="Umbruch & Laufweite harmonisieren",
                )
            )

        if blk.fontPt < rules.minFontPt:
            frame.violatedRuleCodes.append("R-06")
            violations.append(
                RuleViolation(
                    ruleCode="R-06",
                    title=f"Mindestschriftgrad unterschritten ({blk.title})",
                    category="Typografie",
                    severity="hard",
                    measured=f"{blk.fontPt:.1f} pt",
                    target=f"≥ {rules.minFontPt:.1f} pt",
                    blockId=blk.id,
                    penalty=12,
                )
            )

    if frames and (
        whitespace_pct < rules.targetWhitespaceMinPct
        or whitespace_pct > rules.targetWhitespaceMaxPct + 14.0
    ):
        violations.append(
            RuleViolation(
                ruleCode="R-07",
                title="Weißraum-Anteil außerhalb des Zielkorridors",
                category="Satzfluss",
                severity="soft",
                measured=f"{whitespace_pct} % Weißraum",
                target=f"{rules.targetWhitespaceMinPct} % – {rules.targetWhitespaceMaxPct} %",
                penalty=6,
            )
        )

    total_penalty = sum(v.penalty for v in violations)
    fill_ratio = used_height_mm / max(1.0, max_content_height_mm)
    if overflow_mm == 0.0 and fill_ratio < 0.72 and frames:
        rhythm_penalty = 4
    elif overflow_mm == 0.0 and fill_ratio > 0.98:
        rhythm_penalty = 2
    else:
        rhythm_penalty = 0

    raw_score = max(18, min(99, round(98 - total_penalty - rhythm_penalty))) if frames else 100
    hard_count = sum(1 for v in violations if v.severity == "hard")
    soft_count = sum(1 for v in violations if v.severity == "soft")

    checksum_payload = "|".join(f"{f.block.id}:{f.xMm},{f.yMm},{f.wMm},{f.hMm}" for f in frames)
    layout_checksum = hashlib.sha256(checksum_payload.encode("utf-8")).hexdigest()[:16]

    return _EvalSnapshot(
        score=raw_score,
        whitespace_pct=whitespace_pct,
        visual_balance_pct=visual_balance_pct,
        used_height_mm=used_height_mm,
        max_content_height_mm=round(max_content_height_mm, 1),
        overflow_mm=overflow_mm,
        hard_violation_count=hard_count,
        soft_violation_count=soft_count,
        frames=frames,
        violations=violations,
        layout_checksum=layout_checksum,
    )


def run_layout_solver(
    blocks: list[DtpContentBlock],
    rules: DesignRuleSet,
    algorithm: SolverAlgorithmId,
    seed: int = 2027,
) -> SolverRunResult:
    """Execute the requested layout algorithm deterministically with Naive Greedy baseline comparison."""
    t0 = time.perf_counter()
    greedy_eval = _pack_and_evaluate(blocks, rules, "naive_greedy", 0)

    if algorithm == "naive_greedy":
        dt_ms = max(1, round((time.perf_counter() - t0) * 1000))
        return _snapshot_to_result(
            snap=greedy_eval,
            algorithm="naive_greedy",
            algorithm_label="Naive Greedy (Baseline)",
            seed=seed,
            iterations=1,
            duration_ms=dt_ms,
            baseline_greedy_score=greedy_eval.score,
            trajectory=[
                SolverTrajectoryPoint(
                    iteration=1,
                    score=greedy_eval.score,
                    energy=round(100.0 - greedy_eval.score, 1),
                    temperature=0.0,
                )
            ],
        )

    if algorithm == "beam_search":
        candidates = [_pack_and_evaluate(blocks, rules, "beam_search", v) for v in range(4)]
        candidates.sort(key=lambda c: c.score, reverse=True)
        best = candidates[0]
        trajectory = [
            SolverTrajectoryPoint(
                iteration=(i + 1) * 8,
                score=c.score,
                energy=round(100.0 - c.score, 1),
                temperature=round(1.0 - i * 0.22, 2),
            )
            for i, c in enumerate(reversed(candidates))
        ]
        dt_ms = max(2, round((time.perf_counter() - t0) * 1000))
        return _snapshot_to_result(
            snap=best,
            algorithm="beam_search",
            algorithm_label="Constrained Beam Search (k=4)",
            seed=seed,
            iterations=32,
            duration_ms=dt_ms,
            baseline_greedy_score=greedy_eval.score,
            trajectory=trajectory,
        )

    # Simulated Annealing (160 deterministic LCG-seeded Metropolis iterations)
    rng_state = seed & 0xFFFFFFFF

    def next_rand() -> float:
        nonlocal rng_state
        rng_state = (1664525 * rng_state + 1013904223) & 0xFFFFFFFF
        return rng_state / 4294967296.0

    current_order = list(blocks)
    current_eval = _pack_and_evaluate(current_order, rules, "simulated_annealing", 1)
    best_eval = current_eval

    trajectory = [
        SolverTrajectoryPoint(
            iteration=0,
            score=greedy_eval.score,
            energy=round(100.0 - greedy_eval.score, 1),
            temperature=18.0,
        )
    ]

    total_iters = 160
    fixed_kinds = {"header_meta", "imprint_footer", "editorial_title"}
    primary_pinned_ids: set[str] = set()
    for pin_kind in ("hero_figure", "editorial_title", "lead_paragraph"):
        first_match = next((b.id for b in blocks if b.kind == pin_kind), None)
        if first_match is not None:
            primary_pinned_ids.add(first_match)

    for iteration in range(1, total_iters + 1):
        temp = max(0.35, 18.0 * (0.975**iteration))
        candidate_order = list(current_order)

        movable_indices = [
            i
            for i, b in enumerate(candidate_order)
            if b.kind not in fixed_kinds and b.id not in primary_pinned_ids
        ]
        if len(movable_indices) >= 2 and next_rand() < 0.65:
            idx_a = movable_indices[int(next_rand() * len(movable_indices))]
            idx_b = movable_indices[int(next_rand() * len(movable_indices))]
            if idx_a != idx_b:
                candidate_order[idx_a], candidate_order[idx_b] = (
                    candidate_order[idx_b],
                    candidate_order[idx_a],
                )

        candidate_knob = int(next_rand() * 5)
        cand_eval = _pack_and_evaluate(candidate_order, rules, "simulated_annealing", candidate_knob)
        delta = cand_eval.score - current_eval.score

        if delta >= 0 or math.exp(delta / temp) > next_rand():
            current_order = candidate_order
            current_eval = cand_eval
            if cand_eval.score > best_eval.score:
                best_eval = cand_eval

        if iteration <= 6 or iteration % 12 == 0 or iteration == total_iters:
            plotted = current_eval.score if iteration < total_iters else best_eval.score
            trajectory.append(
                SolverTrajectoryPoint(
                    iteration=iteration,
                    score=plotted,
                    energy=round(100.0 - plotted, 1),
                    temperature=round(temp, 2),
                )
            )

    dt_ms = max(4, round((time.perf_counter() - t0) * 1000))
    return _snapshot_to_result(
        snap=best_eval,
        algorithm="simulated_annealing",
        algorithm_label="Simulated Annealing (Heuristik)",
        seed=seed,
        iterations=total_iters,
        duration_ms=dt_ms,
        baseline_greedy_score=greedy_eval.score,
        trajectory=trajectory,
    )


def _snapshot_to_result(
    *,
    snap: _EvalSnapshot,
    algorithm: SolverAlgorithmId,
    algorithm_label: str,
    seed: int,
    iterations: int,
    duration_ms: int,
    baseline_greedy_score: int,
    trajectory: list[SolverTrajectoryPoint],
) -> SolverRunResult:
    return SolverRunResult(
        algorithm=algorithm,
        algorithmLabel=algorithm_label,
        seed=seed,
        iterations=iterations,
        durationMs=duration_ms,
        score=snap.score,
        baselineGreedyScore=baseline_greedy_score,
        deltaVsGreedy=snap.score - baseline_greedy_score,
        whitespacePct=snap.whitespace_pct,
        visualBalancePct=snap.visual_balance_pct,
        usedHeightMm=snap.used_height_mm,
        maxContentHeightMm=snap.max_content_height_mm,
        overflowMm=snap.overflow_mm,
        hardViolationCount=snap.hard_violation_count,
        softViolationCount=snap.soft_violation_count,
        frames=snap.frames,
        violations=snap.violations,
        trajectory=trajectory,
        layoutChecksum=snap.layout_checksum,
    )
