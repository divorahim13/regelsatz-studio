"""Comprehensive unit, determinism, security, and edge-case tests for FastAPI Solver."""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _sample_blocks() -> list[dict[str, object]]:
    return [
        {
            "id": "blk-meta",
            "kind": "header_meta",
            "title": "HOCHSCHULVERBAND DACH · SATZRICHTLINIE 01/2027",
            "eyebrow": "DIN A4 · 3 MM BESCHNITT",
            "body": "Gestaltungsmerkblatt",
            "preferredColSpan": 12,
            "baseHeightMm": 13,
            "fontPt": 8.5,
            "contrastRatio": 11.4,
        },
        {
            "id": "blk-fig",
            "kind": "hero_figure",
            "title": "Abb. 1 — 12-Spalten-Satzraster",
            "body": "Satzspiegel",
            "preferredColSpan": 12,
            "baseHeightMm": 44,
            "fontPt": 9.0,
            "contrastRatio": 9.8,
            "imageDpi": 320,
        },
        {
            "id": "blk-h1",
            "kind": "editorial_title",
            "title": "Richtlinien für den Hochschulsatz",
            "body": "Untertitel",
            "preferredColSpan": 12,
            "baseHeightMm": 28,
            "fontPt": 18.5,
            "contrastRatio": 17.6,
        },
        {
            "id": "blk-lead",
            "kind": "lead_paragraph",
            "title": "Einleitung",
            "body": "Hochschulen publizieren Merkblätter im DIN-A4-Format.",
            "preferredColSpan": 12,
            "baseHeightMm": 27,
            "fontPt": 9.5,
            "contrastRatio": 12.8,
        },
        {
            "id": "blk-box-a",
            "kind": "info_callout",
            "title": "Pflichtregel R-01",
            "body": "12-Spalten-Satzspiegel.",
            "preferredColSpan": 6,
            "baseHeightMm": 34,
            "fontPt": 9.0,
            "contrastRatio": 7.4,
        },
        {
            "id": "blk-box-b",
            "kind": "quote_block",
            "title": "Pflichtregel R-02",
            "body": "Kontrast ≥ 4,5:1.",
            "preferredColSpan": 6,
            "baseHeightMm": 34,
            "fontPt": 9.0,
            "contrastRatio": 6.8,
        },
        {
            "id": "blk-tab",
            "kind": "data_table",
            "title": "Prüfmatrix",
            "body": "Grenzwerte",
            "preferredColSpan": 12,
            "baseHeightMm": 40,
            "fontPt": 8.8,
            "contrastRatio": 13.2,
        },
        {
            "id": "blk-kpi",
            "kind": "metric_row",
            "title": "Kennzahlen",
            "body": "Referenzwerte",
            "preferredColSpan": 12,
            "baseHeightMm": 22,
            "fontPt": 9.0,
            "contrastRatio": 14.1,
        },
        {
            "id": "blk-foot",
            "kind": "imprint_footer",
            "title": "Impressum",
            "body": "Dezernat Hochschulkommunikation",
            "preferredColSpan": 12,
            "baseHeightMm": 13,
            "fontPt": 8.5,
            "contrastRatio": 8.2,
        },
    ]


def test_health_and_readiness_with_security_headers() -> None:
    r1 = client.get("/health")
    assert r1.status_code == 200
    assert r1.json()["status"] == "ok"
    assert r1.headers["x-content-type-options"] == "nosniff"
    assert r1.headers["x-frame-options"] == "DENY"

    r2 = client.get("/ready")
    assert r2.status_code == 200
    assert r2.json()["status"] == "ready"


def test_simulated_annealing_beats_naive_greedy_deterministically() -> None:
    payload_greedy = {
        "blocks": _sample_blocks(),
        "rules": {},
        "algorithm": "naive_greedy",
        "seed": 2027,
    }
    payload_sa = {**payload_greedy, "algorithm": "simulated_annealing"}

    res_g = client.post("/api/v1/solver/optimize", json=payload_greedy)
    res_sa1 = client.post("/api/v1/solver/optimize", json=payload_sa)
    res_sa2 = client.post("/api/v1/solver/optimize", json=payload_sa)

    assert res_g.status_code == 200
    assert res_sa1.status_code == 200
    assert res_sa2.status_code == 200

    dg = res_g.json()
    dsa1 = res_sa1.json()
    dsa2 = res_sa2.json()

    assert dsa1["score"] > dg["score"]
    assert dsa1["deltaVsGreedy"] == dsa1["score"] - dg["score"]
    assert dsa1["layoutChecksum"] == dsa2["layoutChecksum"]
    assert dsa1["hardViolationCount"] == 0
    assert len(dsa1["trajectory"]) >= 10


def test_beam_search_and_rule_violations_stress_case() -> None:
    blocks = _sample_blocks()
    blocks[1]["imageDpi"] = 180
    blocks[3]["hasOrphanLine"] = True
    blocks[4]["contrastRatio"] = 3.2
    blocks[5]["fontPt"] = 7.0

    res = client.post(
        "/api/v1/solver/optimize",
        json={"blocks": blocks, "rules": {"minFontPt": 8.5}, "algorithm": "beam_search", "seed": 42},
    )
    assert res.status_code == 200
    body = res.json()
    codes = {v["ruleCode"] for v in body["violations"]}
    assert {"R-03", "R-04", "R-05", "R-06"}.issubset(codes)
    assert body["hardViolationCount"] >= 3


def test_empty_blocks_and_invalid_inputs_edge_cases() -> None:
    # Empty block list must not crash (zero division-by-zero)
    r_empty = client.post(
        "/api/v1/solver/optimize",
        json={"blocks": [], "rules": {}, "algorithm": "simulated_annealing", "seed": 1},
    )
    assert r_empty.status_code == 200
    assert r_empty.json()["frames"] == []
    assert r_empty.json()["score"] == 100

    # Invalid algorithm rejected with 422
    r_bad_algo = client.post(
        "/api/v1/solver/optimize",
        json={"blocks": [], "rules": {}, "algorithm": "quantum_magic"},
    )
    assert r_bad_algo.status_code == 422

    # Out-of-bounds margin rejected with 422
    r_bad_margin = client.post(
        "/api/v1/solver/optimize",
        json={"blocks": [], "rules": {"marginSideMm": 99}, "algorithm": "naive_greedy"},
    )
    assert r_bad_margin.status_code == 422


def test_ki_agent_pipeline_redacts_pii_and_synthesizes_blocks() -> None:
    prompt = (
        "Füge ein DIN-Normzitat und IDML-Datenfeld hinzu; Kontakt max.mustermann@uni-leipzig.de, "
        "Tel +49 341 9710800, IBAN DE89370400440532013000; streng auf AAA 7:1 und 5 mm Beschnitt."
    )
    res = client.post(
        "/api/v1/agent/plan",
        json={"prompt": prompt, "blocks": _sample_blocks(), "rules": {}, "seed": 2027},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["piiRedactionsCount"] == 3
    assert "max.mustermann@uni-leipzig.de" not in body["sanitizedPrompt"]
    assert "DE89370400440532013000" not in body["sanitizedPrompt"]
    assert body["rules"]["minContrastAa"] == 7.0
    assert body["rules"]["bleedMm"] == 5.0
    assert body["plan"]["addedBlocksCount"] == 2
    assert len(body["plan"]["steps"]) == 3


def test_exporters_xml_json_pdf_and_xml_injection_escaping() -> None:
    blocks = _sample_blocks()
    blocks[2]["title"] = 'Titel mit <script>alert("xss")</script> & "Anführungszeichen"'
    opt = client.post(
        "/api/v1/solver/optimize",
        json={"blocks": blocks, "rules": {}, "algorithm": "simulated_annealing", "seed": 2027},
    ).json()

    req = {
        "documentTitle": 'Merkblatt <Test> & "Prüfung"',
        "documentCode": "HS-DTP-2027--04",
        "rules": {},
        "result": opt,
    }

    r_xml = client.post("/api/v1/export/idml", json=req)
    assert r_xml.status_code == 200
    assert "<script>" not in r_xml.text
    # Must parse strictly as valid XML 1.0!
    root = ET.fromstring(r_xml.text)  # noqa: S314
    assert root.tag.endswith("Spread")

    r_json = client.post("/api/v1/export/json", json=req)
    assert r_json.status_code == 200
    parsed = json.loads(r_json.text)
    assert parsed["schema"] == "https://regelsatz.studio/schemas/dtp-layout-ast-v1.json"
    assert len(parsed["frames"]) == len(blocks)

    r_pdf = client.post("/api/v1/export/pdf", json=req)
    assert r_pdf.status_code == 200
    assert r_pdf.headers["content-type"] == "application/pdf"
    assert r_pdf.content.startswith(b"%PDF-1.")
    assert len(r_pdf.content) > 1000
