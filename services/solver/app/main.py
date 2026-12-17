"""RegelSatz Studio — FastAPI Microservice (:8100)."""

from __future__ import annotations

import os
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from app.engine.agent_pipeline import synthesize_german_brief
from app.engine.exporters import (
    generate_a4_pdf_bytes,
    generate_canonical_ast_json,
    generate_idml_xml,
)
from app.engine.solver import run_layout_solver
from app.schemas import (
    AgentPlanFullResponse,
    AgentPlanRequest,
    DesignRuleSet,
    DtpContentBlock,
    ExportRequest,
    SolverOptimizeRequest,
    SolverRunResult,
)

app = FastAPI(
    title="RegelSatz Studio — DTP Heuristic Solver API",
    version="1.0.0",
    description=(
        "FastAPI microservice providing ISO A4 12-column declarative design-rule validation, "
        "multi-algorithm heuristic layout optimization (Naive Greedy, Beam Search, Simulated Annealing), "
        "3-stage KI-Agenten-Pipeline with PII-Guard, and IDML-XML / DTP-JSON / PDF export."
    ),
)

allowed_origins = [
    o.strip()
    for o in os.getenv(
        "CORS_ORIGINS",
        "http://127.0.0.1:4100,http://localhost:4100,http://127.0.0.1:4200,http://localhost:4200",
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-Id"],
)


@app.middleware("http")
async def add_security_headers(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "regelsatz-solver", "version": "1.0.0"}


@app.get("/ready")
def ready() -> dict[str, object]:
    probe = run_layout_solver(
        blocks=[
            DtpContentBlock(
                id="probe-h1",
                kind="editorial_title",
                title="Readiness Probe",
                body="Probe",
                preferredColSpan=12,
                baseHeightMm=24.0,
                fontPt=16.0,
                contrastRatio=12.0,
            )
        ],
        rules=DesignRuleSet(),
        algorithm="simulated_annealing",
        seed=1,
    )
    return {"status": "ready", "probeScore": probe.score, "checksum": probe.layoutChecksum}


@app.post("/api/v1/solver/optimize", response_model=SolverRunResult, response_model_exclude_none=True)
def optimize_layout(req: SolverOptimizeRequest) -> SolverRunResult:
    return run_layout_solver(
        blocks=req.blocks,
        rules=req.rules,
        algorithm=req.algorithm,
        seed=req.seed,
    )


@app.post("/api/v1/agent/plan", response_model=AgentPlanFullResponse, response_model_exclude_none=True)
def plan_german_brief(req: AgentPlanRequest) -> AgentPlanFullResponse:
    return synthesize_german_brief(
        prompt=req.prompt,
        current_blocks=req.blocks,
        current_rules=req.rules,
        seed=req.seed,
    )


@app.post("/api/v1/export/idml", response_class=PlainTextResponse)
def export_idml(req: ExportRequest) -> Response:
    xml_text = generate_idml_xml(req.documentTitle, req.documentCode, req.rules, req.result)
    return Response(content=xml_text, media_type="application/xml; charset=utf-8")


@app.post("/api/v1/export/json", response_class=PlainTextResponse)
def export_json(req: ExportRequest) -> Response:
    json_text = generate_canonical_ast_json(req.documentTitle, req.documentCode, req.rules, req.result)
    return Response(content=json_text, media_type="application/json; charset=utf-8")


@app.post("/api/v1/export/pdf")
def export_pdf(req: ExportRequest) -> Response:
    pdf_bytes = generate_a4_pdf_bytes(req.documentTitle, req.documentCode, req.rules, req.result)
    safe_name = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in req.documentCode.lower())
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.pdf"'},
    )
