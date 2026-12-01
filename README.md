# GoatEV

A study and training app for live no-limit hold'em cash games (9-max).
Recreate a hand after your session, and the coach recommends fold / call / raise
with the exact math and a plain-language explanation, adjusted for the opponent type.

## Status

| Part | State |
|---|---|
| Engine Step 1: scenario validation, pot odds, effective stack, SPR | ✅ |
| Engine Step 2: equity (exact on flop, Monte Carlo preflop, ranges, card removal) | ✅ |
| Engine Step 3A: range notation (`QQ+, AKs, A5s-A2s`) → combos | ✅ |
| Engine Step 3B: preflop charts by position + action (open, call, 3bet, call_3bet, 4bet) | ✅ |
| Engine Step 3C: villain types reshape ranges + fold rates, limp ranges | ✅ |
| Engine Step 4A: EV formulas (fold, call, bet/raise with fold equity) | ✅ |
| Engine Step 4B: decision engine — `decide(scenario)` → best play + number sheet | ✅ |
| Step 5: explanations — Claude explains the engine's numbers, code checks every number, template fallback | ✅ |
| Engine 4C–4F: flop action narrows range, fold-rate sensitivity + override, villain re-raises, implied / reverse implied odds | ✅ |
| API (FastAPI): /health, /villain-types, /validate, /coach | ✅ |
| Frontend (Next.js): Scenario Builder table, card picker, coach panel, BB/Chips, phone layout | ✅ |
| Streaming explanations (verdict in ~1s, text types in, checked at the end) | ✅ |
| Training mode v1: random preflop/flop spots, filters, instant grading, session stats | ✅ |
| Hand history + database (Postgres), deploy | ⏳ next |
| API, frontend, database, deploy | later |

## Engine

```powershell
cd engine
python -m pip install treys anthropic pytest
python -m pytest -q
```

Explanations use Claude when `ANTHROPIC_API_KEY` is set in your environment
(never commit the key). Without it, a template explanation is used.

```powershell
cd engine
python -m goatev_engine.explain
```

## API

```powershell
python -m pip install -e engine          # once: makes the engine importable
cd api
python -m pytest -q                      # API tests (no server or Claude needed)
python -m uvicorn app.main:app --reload  # start the server
```

Then open http://localhost:8000/docs to try every endpoint in the browser.

| Endpoint | Does |
|---|---|
| `GET /health` | Server is up |
| `GET /villain-types` | The 5 villain types |
| `POST /validate` | Lists every problem with a hand |
| `POST /coach` | Hand in → verdict, options with EV, numbers, explanation |

Settings (environment variables): `ANTHROPIC_API_KEY` (Claude explanations),
`GOATEV_CORS_ORIGINS` (frontend addresses, default `http://localhost:3000`),
`GOATEV_SAMPLES` (equity samples per villain hand, default 200).

## Frontend

```powershell
cd frontend
npm install
npm run dev     # http://localhost:3000 (needs the API running on :8000)
```

## Stack

Python engine (treys, pytest) → FastAPI → Next.js / TypeScript → Postgres.
