import random

import pytest

from goatev_engine.decision import POSTFLOP_ORDER, decide
from goatev_engine.scenario import POSITIONS
from goatev_engine.training import OPEN_TO, START_STACK, deal_spot
from goatev_engine.villains import villain_range


def many(n=200, **kw):
    rng = random.Random(7)
    return [deal_spot(rng, **kw) for _ in range(n)]


def test_every_dealt_spot_is_valid():
    for s in many():
        s.validate()                                                  # no ScenarioError
        villain_range(s.villain_type, s.villain_position, s.villain_action)  # chart exists


def test_villain_always_opens_before_hero():
    for s in many():
        assert POSITIONS.index(s.villain_position) < POSITIONS.index(s.hero_position)


def test_same_seed_same_spot():
    a = deal_spot(random.Random(42))
    b = deal_spot(random.Random(42))
    assert a == b


def test_filters_are_respected():
    assert all(s.street == "preflop" for s in many(50, street="preflop"))
    assert all(s.street == "flop" and len(s.board) == 3 for s in many(50, street="flop"))
    assert all(s.villain_type == "nit" for s in many(50, villain_type="nit"))


def test_random_deals_cover_both_streets_and_all_types():
    spots = many(300)
    assert {s.street for s in spots} == {"preflop", "flop"}
    assert len({s.villain_type for s in spots}) == 5


@pytest.mark.parametrize("hero,villain,pot,to_call", [
    ("BTN", "CO", 9, 6),    # blinds 1 + 2 still in, open to 6
    ("BB", "CO", 9, 4),     # BB already posted 2
    ("SB", "BTN", 9, 5),    # SB already posted 1
    ("BB", "SB", 8, 4),     # the SB's 1 is part of their 6
])
def test_preflop_pot_math(hero, villain, pot, to_call):
    rng = random.Random(0)
    for _ in range(3000):
        s = deal_spot(rng, street="preflop")
        if s.hero_position == hero and s.villain_position == villain:
            assert s.pot == pot and s.to_call == to_call
            assert s.villain_stack == START_STACK - OPEN_TO
            return
    pytest.fail(f"never dealt {hero} vs {villain}")


def test_flop_pot_and_stacks_add_up():
    for s in many(street="flop"):
        bet = s.to_call
        assert s.villain_stack == START_STACK - OPEN_TO - bet
        assert s.hero_stack == START_STACK - OPEN_TO
        assert 12 <= s.pot - bet <= 15          # two opens plus any folded blinds
        assert not set(s.hero_cards) & set(s.board)


def test_hero_first_to_act_never_faces_a_check():
    # If hero is out of position and nobody bet, villain hasn't acted - fine.
    # If hero is in position, a 0 to_call means villain checked. Both appear.
    spots = many(300, street="flop")
    ip = [s for s in spots if POSTFLOP_ORDER.index(s.hero_position) > POSTFLOP_ORDER.index(s.villain_position)]
    assert any(s.to_call == 0 for s in ip) and any(s.to_call > 0 for s in ip)


def test_preflop_spots_are_real_decisions():
    # Hands come from near the edge of hero's range, so most spots should be close:
    # the best non-fold option is within 1 BB ($2) of folding, or better than folding.
    # (Many close spots still SAY fold, because ties go to the lower-risk play.)
    rng = random.Random(3)
    real = 0
    for _ in range(25):
        d = decide(deal_spot(rng, street="preflop"), samples=40, seed=1)
        best_play = max(o.ev for o in d.options if o.action != "fold")
        real += best_play > -2.0
    assert real >= 15
