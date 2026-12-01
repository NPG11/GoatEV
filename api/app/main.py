"""
main.py — GoatEV's own API: the "front desk" in front of the engine.

    GET  /health          is the server up?
    GET  /villain-types   the 5 villain types, for the picker
    POST /validate        check a hand while it's being built
    POST /coach           the main one: hand in -> verdict + options + explanation
    POST /coach/stream    same answer, streamed: numbers first, then the explanation word by word
    POST /training/deal   Training mode: a random practice spot, already solved

Run it locally (from the api folder):
    python -m uvicorn app.main:app --reload
then open http://localhost:8000/docs to try every endpoint in the browser.
"""

import json
import os
import random
from dataclasses import asdict
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from goatev_engine.decision import Decision, Option, decide
from goatev_engine.explain import Explanation, explain, explain_stream, verdict_line
from goatev_engine.facts import fold_sensitivity_sentence
from goatev_engine.scenario import Scenario, ScenarioError
from goatev_engine.training import deal_spot
from goatev_engine.villains import PROFILES, villain_range

from .schemas import (
    CoachIn, CoachOut, DealIn, DealOut, HandIn, OptionOut, ValidateOut, VillainTypeOut,
)

# Secrets and settings live in GoatEV/.env (never committed - see .env.example).
# Real environment variables win over the file.
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

app = FastAPI(
    title="GoatEV API",
    version="0.1.0",
    description="Poker coach for live 9-max no-limit hold'em cash games.",
)

# The frontend runs on a different address (localhost:3000 while developing),
# so the browser needs permission to call us. That permission is CORS.
ALLOWED_ORIGINS = os.getenv("GOATEV_CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Dependencies: small functions FastAPI calls for each request.
# Tests swap them out (e.g. a fake Claude) without touching the endpoints.
# ---------------------------------------------------------------------------

def get_samples() -> int:
    """Monte Carlo samples per villain combo (more = slower but steadier)."""
    return int(os.getenv("GOATEV_SAMPLES", "200"))


@lru_cache(maxsize=1)
def _claude_client():
    import anthropic
    return anthropic.Anthropic()      # reads ANTHROPIC_API_KEY from the environment


def get_claude():
    """The Claude client, or None if there's no API key configured."""
    if not os.getenv("ANTHROPIC_API_KEY"):
        return None
    try:
        return _claude_client()
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def to_scenario(hand: HandIn) -> Scenario:
    fields = hand.model_dump(include=set(HandIn.model_fields))
    return Scenario(**fields)


def option_out(o: Option, big_blind: float) -> OptionOut:
    return OptionOut(
        action=o.action,
        label=o.label(big_blind),
        amount=o.amount,
        amount_bb=round(o.amount / big_blind, 2),
        ev=round(o.ev, 2),
        ev_bb=round(o.ev / big_blind, 2),
        villain_folds=o.fold_pct,
        equity_when_called=o.equity_when_called,
        folds_needed_for_bluff=o.breakeven_fold,
        villain_reraises=o.reraise_pct,
        answer_to_reraise=o.vs_reraise,
    )


def unprocessable(errors: list[str]) -> HTTPException:
    """422 = 'I understood the request, but the hand itself is impossible.'"""
    return HTTPException(status_code=422, detail={"errors": errors})


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/villain-types", response_model=list[VillainTypeOut])
def villain_types():
    return [VillainTypeOut(key=p.key, label=p.label, summary=p.summary)
            for p in PROFILES.values()]


@app.post("/validate", response_model=ValidateOut)
def validate(hand: HandIn):
    s = to_scenario(hand)
    errors = s.errors()
    if not errors:
        try:   # e.g. "BB can't 'open' preflop"
            villain_range(s.villain_type, s.villain_position, s.villain_action)
        except ValueError as e:
            errors.append(str(e))
    return ValidateOut(valid=not errors, errors=errors)


NO_CLAUDE_NOTE = "Claude isn't configured on this server (no ANTHROPIC_API_KEY)."


def run_engine(req: CoachIn, samples: int):
    """Scenario + decision, or a 422 listing what's wrong with the hand."""
    s = to_scenario(req)
    try:
        return s, decide(s, samples=samples, fold_override=req.fold_override)
    except ScenarioError as e:
        raise unprocessable(str(e).split("; "))
    except ValueError as e:
        raise unprocessable([str(e)])


def engine_part(s: Scenario, d: Decision) -> dict:
    """Everything the engine decided - no explanation yet."""
    ranked = sorted(d.options, key=lambda o: o.ev, reverse=True)
    return dict(
        best=option_out(d.best, s.big_blind).model_dump(),
        close_spot=d.close,
        options=[option_out(o, s.big_blind).model_dump() for o in ranked],
        numbers=d.numbers,
        how_sure=fold_sensitivity_sentence(d.numbers),
        limitations=list(d.limitations),
    )


def explanation_part(e: Explanation, wanted_claude: bool, claude) -> dict:
    note = NO_CLAUDE_NOTE if wanted_claude and claude is None else e.error
    return dict(verdict=e.verdict, explanation=e.body, explained_by=e.source,
                explain_note=note, claude_attempts=e.attempts)


@app.post("/coach", response_model=CoachOut)
def coach(req: CoachIn, samples: int = Depends(get_samples), claude=Depends(get_claude)):
    """The whole answer in one response (waits for the full explanation)."""
    s, d = run_engine(req, samples)
    e = explain(s, d, client=claude, use_claude=req.explain_with_claude and claude is not None)
    return CoachOut(**engine_part(s, d), **explanation_part(e, req.explain_with_claude, claude))


@app.post("/training/deal", response_model=DealOut)
def training_deal(req: DealIn, samples: int = Depends(get_samples)):
    """Deal a random practice spot and solve it. The answer comes along so the
    app can grade you instantly; it stays hidden until you pick a play."""
    rng = random.Random(req.seed)
    s = deal_spot(rng, street=req.street, villain_type=req.villain_type)
    d = decide(s, samples=samples)
    return DealOut(hand=HandIn(**asdict(s)), verdict=verdict_line(s, d), **engine_part(s, d))


def sse(event: str, data: dict) -> str:
    """One Server-Sent Event: a name line, a JSON data line, a blank line."""
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@app.post("/coach/stream")
def coach_stream(req: CoachIn, samples: int = Depends(get_samples), claude=Depends(get_claude)):
    """Same answer, streamed as Server-Sent Events so the app can show it sooner:

        event: decision  - verdict, options and numbers (as soon as the engine is done)
        event: delta     - a piece of Claude's explanation (repeats while Claude writes)
        event: done      - the final, number-checked explanation; replaced=true means
                           the streamed draft failed the check and this text replaces it
    """
    s, d = run_engine(req, samples)          # bad hands still get a normal 422
    use_claude = req.explain_with_claude and claude is not None

    def events():
        # The verdict is code-written, so it goes out before Claude starts writing.
        yield sse("decision", {**engine_part(s, d), "verdict": verdict_line(s, d)})
        for kind, value in explain_stream(s, d, client=claude, use_claude=use_claude):
            if kind == "delta":
                yield sse("delta", {"text": value})
            else:
                yield sse("done", {**explanation_part(value, req.explain_with_claude, claude),
                                   "replaced": value.replaced})

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
