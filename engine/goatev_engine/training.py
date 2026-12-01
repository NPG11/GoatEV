"""
training.py — deal random, realistic practice spots.

v1 spots (hero vs one villain, $1/$2, 100 BB deep):

  PREFLOP  villain opens to $6 from an earlier seat; hero decides.
  FLOP     villain opened, hero called, the flop comes; then either
             - villain bets (hero faces a bet), or
             - it's checked to hero (hero in position), or
             - hero acts first (hero out of position).

Hero's cards are NOT purely random - that would be mostly trivial folds.
  preflop: from a stretched version of hero's calling + 3-betting range,
           so many hands sit near the edge where the decision is hard.
  flop:    from hero's calling range for that seat (hands you'd really have).

Everything is driven by a random.Random, so a seed makes a deal repeatable.
"""

import random

from .charts import chart_range
from .decision import POSTFLOP_ORDER
from .equity import FULL_DECK
from .ranges import Range, range_to_combos
from .scenario import POSITIONS, VILLAIN_TYPES, Scenario
from .villains import reshape

SMALL_BLIND, BIG_BLIND = 1.0, 2.0
START_STACK = 200.0
OPEN_TO = 6.0                       # villain raises to 3 BB
FLOP_BET_SIZES = (0.33, 0.5, 0.75)  # villain's flop bet, as a share of the pot
EDGE_STRETCH = 2.0                  # how far past hero's range preflop hands may come from

# Seats that can open (everyone except the BB).
OPENERS = [p for p in POSITIONS if p != "BB"]


def _posted(pos: str) -> float:
    return {"SB": SMALL_BLIND, "BB": BIG_BLIND}.get(pos, 0.0)


def _hero_range(hero: str, street: str) -> Range:
    """Where hero's cards come from (see module docstring).
    Hero always acts after an opener, so hero is never UTG and these charts exist."""
    call = chart_range(hero, "call")
    if street == "flop":
        return call
    return reshape({**call, **chart_range(hero, "3bet")}, EDGE_STRETCH)


def _pick_combo(rng: random.Random, r: Range, dead: list[str]) -> list[str]:
    combos, weights = range_to_combos(r, dead)
    return list(rng.choices(combos, weights=weights)[0])


def deal_spot(
    rng: random.Random,
    street: str | None = None,
    villain_type: str | None = None,
) -> Scenario:
    """One random practice spot. street / villain_type: None = random."""
    street = street or rng.choice(["preflop", "flop"])
    if street not in ("preflop", "flop"):
        raise ValueError("street must be 'preflop' or 'flop'")
    villain_type = villain_type or rng.choice(VILLAIN_TYPES)
    if villain_type not in VILLAIN_TYPES:
        raise ValueError(f"unknown villain type '{villain_type}'")

    # Villain opens; hero sits in any seat that acts after the opener.
    villain = rng.choice(OPENERS)
    hero = rng.choice(POSITIONS[POSITIONS.index(villain) + 1:])

    if street == "preflop":
        hero_cards = _pick_combo(rng, _hero_range(hero, "preflop"), [])
        # Pot = both blinds + villain's raise (a blind who opens already counts in OPEN_TO).
        dead_blinds = sum(_posted(p) for p in ("SB", "BB") if p != villain)
        return Scenario(
            hero_position=hero, villain_position=villain,
            villain_type=villain_type, villain_action="open",
            hero_cards=hero_cards, board=[], street="preflop",
            pot=OPEN_TO + dead_blinds, to_call=OPEN_TO - _posted(hero),
            hero_stack=START_STACK - _posted(hero), villain_stack=START_STACK - OPEN_TO,
            small_blind=SMALL_BLIND, big_blind=BIG_BLIND,
        )

    # Flop: hero called the open.
    hero_cards = _pick_combo(rng, _hero_range(hero, "flop"), [])
    deck = [c for c in FULL_DECK if c not in hero_cards]
    board = rng.sample(deck, 3)
    blinds_folded = sum(_posted(p) for p in ("SB", "BB") if p not in (villain, hero))
    pot = 2 * OPEN_TO + blinds_folded
    stack = START_STACK - OPEN_TO

    hero_acts_last = POSTFLOP_ORDER.index(hero) > POSTFLOP_ORDER.index(villain)
    if hero_acts_last:
        villain_bets = rng.random() < 0.65          # otherwise villain checked to hero
    else:
        villain_bets = rng.random() < 0.5           # hero checked, villain bet; else hero leads
    bet = round(rng.choice(FLOP_BET_SIZES) * pot) if villain_bets else 0.0

    return Scenario(
        hero_position=hero, villain_position=villain,
        villain_type=villain_type, villain_action="open",
        hero_cards=hero_cards, board=board, street="flop",
        pot=pot + bet, to_call=bet,
        hero_stack=stack, villain_stack=stack - bet,
        small_blind=SMALL_BLIND, big_blind=BIG_BLIND,
    )
