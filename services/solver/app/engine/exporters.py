"""Machine-readable DTP Exporters: Adobe InDesign IDML-XML, Canonical DTP-JSON AST, and DIN A4 PDF."""

from __future__ import annotations

import io
import json
from xml.sax.saxutils import escape as xml_escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as pdf_canvas

from app.schemas import DesignRuleSet, SolverRunResult

MM_TO_PT = 2.83464567


def _esc_attr(value: str) -> str:
    return xml_escape(value, {'"': "&quot;", "'": "&apos;"})


def generate_idml_xml(
    document_title: str,
    document_code: str,
    rules: DesignRuleSet,
    result: SolverRunResult,
) -> str:
    """Build a valid Adobe InDesign IDML Spread XML document with exact pt GeometricBounds."""
    w_pt = f"{rules.pageWidthMm * MM_TO_PT:.2f}"
    h_pt = f"{rules.pageHeightMm * MM_TO_PT:.2f}"
    bleed_pt = f"{rules.bleedMm * MM_TO_PT:.2f}"
    top_pt = f"{rules.marginTopMm * MM_TO_PT:.2f}"
    side_pt = f"{rules.marginSideMm * MM_TO_PT:.2f}"
    bottom_pt = f"{rules.marginBottomMm * MM_TO_PT:.2f}"
    gutter_pt = f"{rules.gutterMm * MM_TO_PT:.2f}"

    frame_lines: list[str] = []
    for frame in result.frames:
        x1 = f"{frame.xMm * MM_TO_PT:.2f}"
        y1 = f"{frame.yMm * MM_TO_PT:.2f}"
        x2 = f"{(frame.xMm + frame.wMm) * MM_TO_PT:.2f}"
        y2 = f"{(frame.yMm + frame.hMm) * MM_TO_PT:.2f}"
        tag = "Rectangle" if frame.block.kind == "hero_figure" else "TextFrame"
        frame_lines.extend(
            [
                (
                    f'    <{tag} Self="{_esc_attr(frame.block.id)}" '
                    f'AppliedObjectStyle="ObjectStyle/{frame.block.kind}" '
                    f'GridColumnStart="{frame.colStart}" GridColumnSpan="{frame.colSpan}">'
                ),
                "      <Properties>",
                f'        <GeometricBounds type="list">{y1} {x1} {y2} {x2}</GeometricBounds>',
                f"        <Label>{xml_escape(frame.block.title)}</Label>",
                "      </Properties>",
                f"    </{tag}>",
            ]
        )

    safe_comment_code = document_code.replace("--", "-")
    safe_title = _esc_attr(document_title)
    safe_code = _esc_attr(document_code)

    lines = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<idPkg:Spread xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging" DOMVersion="19.0">',
        (
            f"  <!-- RegelSatz Studio Maschineller DTP-Export | Dokument: {safe_comment_code} "
            f"| SHA256: {result.layoutChecksum} -->"
        ),
        (
            f'  <Spread Self="spr_{safe_code}" PageCount="1" '
            f'AllowPageShuffle="false" DocumentTitle="{safe_title}">'
        ),
        (
            f'    <Page Self="page_a4_1" Name="1" GeometricBounds="0 0 {h_pt} {w_pt}" '
            f'DocumentBleedUniformSize="{bleed_pt}">'
        ),
        (
            f'      <MarginPreference Top="{top_pt}" Left="{side_pt}" Bottom="{bottom_pt}" '
            f'Right="{side_pt}" ColumnCount="12" ColumnGutter="{gutter_pt}" />'
        ),
        "    </Page>",
        *frame_lines,
        "  </Spread>",
        "</idPkg:Spread>",
    ]
    return "\n".join(lines)


def generate_canonical_ast_json(
    document_title: str,
    document_code: str,
    rules: DesignRuleSet,
    result: SolverRunResult,
) -> str:
    """Build schema-versioned Canonical DTP Layout AST JSON."""
    payload = {
        "schema": "https://regelsatz.studio/schemas/dtp-layout-ast-v1.json",
        "document": {"title": document_title, "code": document_code, "format": "DIN_A4", "unit": "mm"},
        "solver": {
            "algorithm": result.algorithm,
            "seed": result.seed,
            "iterations": result.iterations,
            "score": result.score,
            "deltaVsNaiveGreedy": result.deltaVsGreedy,
            "whitespacePct": result.whitespacePct,
            "visualBalancePct": result.visualBalancePct,
            "checksumSha256Short": result.layoutChecksum,
        },
        "rules": rules.model_dump(),
        "frames": [
            {
                "id": f.block.id,
                "kind": f.block.kind,
                "colStart": f.colStart,
                "colSpan": f.colSpan,
                "boundsMm": {"x": f.xMm, "y": f.yMm, "w": f.wMm, "h": f.hMm},
                "fontPt": f.block.fontPt,
                "contrastRatio": f.block.contrastRatio,
                "violatedRules": f.violatedRuleCodes,
            }
            for f in result.frames
        ],
        "violations": [v.model_dump() for v in result.violations],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def generate_a4_pdf_bytes(
    document_title: str,
    document_code: str,
    rules: DesignRuleSet,
    result: SolverRunResult,
) -> bytes:
    """Render a real ISO DIN A4 (210 x 297 mm) print-ready PDF using ReportLab."""
    buf = io.BytesIO()
    page_w, page_h = A4
    c = pdf_canvas.Canvas(buf, pagesize=A4)
    c.setTitle(document_title)
    c.setAuthor("RegelSatz Studio — Automatisierte DTP-Pipeline")
    c.setSubject(f"{document_code} | Score {result.score}/100 | SHA {result.layoutChecksum}")

    # Bleed / trim indicator frame (3 mm inset reference)
    c.setStrokeColor(colors.HexColor("#d6dae2"))
    c.setLineWidth(0.5)
    c.rect(
        rules.marginSideMm * mm,
        rules.marginBottomMm * mm,
        (rules.pageWidthMm - 2 * rules.marginSideMm) * mm,
        (rules.pageHeightMm - rules.marginTopMm - rules.marginBottomMm) * mm,
        stroke=1,
        fill=0,
    )

    # Render each placed DTP frame in exact top-down mm coordinates converted to ReportLab bottom-up pt
    for frame in result.frames:
        x_pt = frame.xMm * mm
        h_pt = frame.hMm * mm
        w_pt = frame.wMm * mm
        y_pt = page_h - (frame.yMm + frame.hMm) * mm
        if y_pt < 6 * mm:
            y_pt = 6 * mm

        if frame.block.kind in ("info_callout", "quote_block", "idml_slot"):
            c.setFillColor(colors.HexColor("#f6f8fb"))
            c.setStrokeColor(colors.HexColor("#c8ced8"))
            c.setLineWidth(0.6)
            c.roundRect(x_pt, y_pt, w_pt, h_pt, 3, stroke=1, fill=1)

        c.setFillColor(colors.HexColor("#1a1d24"))
        if frame.block.kind == "editorial_title":
            c.setFont("Times-Bold", 15)
            c.drawString(x_pt + 2, y_pt + h_pt - 15, frame.block.title[:88])
        elif frame.block.kind == "header_meta":
            c.setFont("Helvetica-Bold", 7.5)
            c.drawString(x_pt + 2, y_pt + h_pt - 10, frame.block.title[:96])
            c.setStrokeColor(colors.HexColor("#1a1d24"))
            c.setLineWidth(0.8)
            c.line(x_pt, y_pt + 2, x_pt + w_pt, y_pt + 2)
        elif frame.block.kind == "imprint_footer":
            c.setStrokeColor(colors.HexColor("#4a5160"))
            c.setLineWidth(0.6)
            c.line(x_pt, y_pt + h_pt - 2, x_pt + w_pt, y_pt + h_pt - 2)
            c.setFont("Helvetica", 7.5)
            c.drawString(
                x_pt + 2,
                y_pt + 4,
                f"{frame.block.body[:86]} | {document_code} | SHA {result.layoutChecksum}",
            )
        else:
            c.setFont("Helvetica-Bold", 9.5)
            c.drawString(x_pt + 6, y_pt + h_pt - 13, frame.block.title[:76])
            c.setFont("Helvetica", 8.2)
            c.setFillColor(colors.HexColor("#363c48"))
            body_preview = (frame.block.body or "").replace("\n", " ")[:120]
            c.drawString(x_pt + 6, y_pt + h_pt - 25, body_preview)

    c.showPage()
    c.save()
    return buf.getvalue()
