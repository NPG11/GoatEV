"""
explain.py — Step 5: turn the engine's numbers into a plain-language lesson.

The rule: CODE decides, CLAUDE explains.

  1. The verdict line ("Raise to $30") is written by code from the Decision,
     so the recommendation can never be changed by the language model.
  2. Claude gets the fact sheet (facts.py) and writes the "why".
  3. The checker pulls every number out of Claude's text and compares it
     with the fact sheet. A number that isn't there = the check fails.
  4. On a failed check, Claude gets ONE retry with the bad numbers listed.
     If it fails again (or there's no API key, or the request errors),
     a template explanation built only from the facts is used instead.

So the user always gets an explanation, and every number in it is real.
"""

import json
import re
from dataclasses import dataclass, field

from .decision import Decision, decide
from .facts import allowed_numbers, build_facts
from .scenario import Scenario

MODEL = "claude-opus-5-5"
EFFORT = "low"            # short, well-specified writing task
MAX_TOKENS = 4000

SYSTEM_PROMPT = """\
You are the coach inside GoatEV, a study app for live no-limit hold'em cash games.
The player is reviewing a hand after their session. They play regularly but are
new to poker math, so explain like a friendly coach, not a textbook.

You will get a FACT SHEET in JSON. It was produced by a poker math engine and it
is the only source of truth.

Rules:
- Use only numbers that appear in the fact sheet, written the same way
  (for example "87%" or "$29.42"). Never calculate, round differently, or
  estimate a new number. If you want to compare two numbers, name both;
  don't compute the difference unless it is in the fact sheet.
- The recommendation in the fact sheet is final. Explain why it is best;
  never suggest a different play.
- If close_spot is true, say plainly that it's close and why the
  recommended option was chosen.
- If the fact sheet has "how_sure", include it: it tells the player how far
  the fold-rate estimate can be wrong before the advice changes.
- Describe the player's hand only as "your_hand_right_now" says (made hand,
  draws, outs, overcards). Never add draws, outs, overcards, kickers or
  blockers that it doesn't list.
- Do not restate the recommendation as a headline; the app shows it above
  your text.

Write 3 short paragraphs, about 120-170 words total, in plain text (no markdown
headings, no bullet lists):
1. The main reason this play is best, using the most important 2-3 numbers.
2. How this villain type changes the answer (their range or fold rate).
3. One simple rule of thumb the player can remember at the table.
Briefly explain a poker term the first time you use it (equity, pot odds,
fold equity, SPR).
"""

# Numbers up to this size may appear without being in the fact sheet:
# "1 in 3", "3 paragraphs", card ranks like "a 7".
FREE_SMALL_NUMBER = 10

_NUMBER = re.compile(
    r"(?P<dollar>\$)?(?P<num>\d+(?:\.\d+)?)\s*(?P<unit>%|BB\b|bb\b)?"
)


@dataclass
class Explanation:
    verdict: str                     # written by code, e.g. "Raise to $30 (15 BB)"
    body: str                        # the explanation text
    source: str                      # "claude" or "template"
    check_passed: bool
    bad_numbers: list[str] = field(default_factory=list)
    limitations: tuple[str, ...] = ()
    facts: dict = field(default_factory=dict)
    error: str | None = None         # why Claude wasn't used, if it wasn't
    attempts: int = 0                # Claude requests made (2 = first text failed the check)
    replaced: bool = False           # streaming: the draft shown live was swapped for this text


# ---------------------------------------------------------------------------
# The number checker
# ---------------------------------------------------------------------------

def find_bad_numbers(text: str, facts: dict) -> list[str]:
    """Every number in `text` that does not appear in the fact sheet.

    - Dollar and BB amounts must match a fact-sheet number exactly.
    - Percents may differ by at most 0.5 (so "87%" is fine for 87%).
    - Plain whole numbers up to 10 are always allowed ("1 in 3", "a 7").
    """
    allowed = allowed_numbers(facts)
    bad = []
    for m in _NUMBER.finditer(text):
        token = m.group(0).strip()
        value = float(m.group("num"))
        if m.group("dollar") is None and m.group("unit") is None \
                and value.is_integer() and value <= FREE_SMALL_NUMBER:
            continue
        if any(abs(value - a) < 1e-9 for a in allowed):
            continue
        if m.group("unit") == "%" and any(abs(value - a) <= 0.5 for a in allowed):
            continue
        bad.append(token)
    return bad


def mentions_other_play(text: str, facts: dict) -> bool:
    """Crude guard: the text must not tell the player to make a different play."""
    best = facts["recommendation"]["play"].split()[0]          # fold/check/call/bet/raise/go
    others = {"fold", "call", "raise", "bet", "check"} - {best}
    lowered = text.lower()
    return any(re.search(rf"\byou should {o}\b", lowered) for o in others)


# ---------------------------------------------------------------------------
# Template explanation (no Claude needed)
# ---------------------------------------------------------------------------

def template_explanation(facts: dict) -> str:
    """A plain explanation built only from the fact sheet."""
    m, rec, h = facts["math"], facts["recommendation"], facts["hand"]
    opts = facts["options_best_first"]
    best = opts[0] if opts[0]["option"] == rec["play"] else next(
        o for o in opts if o["option"] == rec["play"])

    lines = [f"Your equity is {m['your_equity']} against this {h['villain_type']}'s range."]
    if m["equity_needed_to_call"] != "n/a (no bet to call)":
        lines.append(f"To call you need {m['equity_needed_to_call']}.")
    lines.append(f"The best option, {rec['play']}, averages {rec['ev']}.")
    if "villain_folds" in best:
        lines.append(
            f"They fold about {best['villain_folds']} of the time here, and when they "
            f"call you still have {best['your_equity_when_called']}.")
    if "edge_over_next_best" in rec:
        lines.append(f"That's {rec['edge_over_next_best']} better than {rec['next_best']}.")
    if rec.get("close_spot"):
        lines.append(rec.get("note", "This is a close spot; the lower-risk option is recommended."))
    if rec.get("how_sure"):
        lines.append(rec["how_sure"])
    return " ".join(lines)


# ---------------------------------------------------------------------------
# Calling Claude
# ---------------------------------------------------------------------------

def _default_client():
    import anthropic
    return anthropic.Anthropic()


def _request(messages: list) -> dict:
    """The request settings shared by the normal and the streaming call."""
    return dict(
        model=MODEL,
        max_tokens=MAX_TOKENS,
        system=SYSTEM_PROMPT,
        output_config={"effort": EFFORT},
        # If a safety classifier declines, retry on a fallback model server-side.
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=messages,
    )


def _text_of(message) -> tuple[str, list]:
    if message.stop_reason == "refusal":
        raise RuntimeError("Claude declined to write this explanation")
    text = "".join(b.text for b in message.content if b.type == "text").strip()
    return text, message.content


def _ask_claude(client, messages: list) -> tuple[str, list]:
    """One request, whole answer at once. Returns (text, content_blocks)."""
    return _text_of(client.beta.messages.create(**_request(messages)))


def _stream_claude(client, messages: list):
    """One request, streamed: yields text pieces as Claude writes them,
    then RETURNS (text, content_blocks) - read it with `yield from`."""
    with client.beta.messages.stream(**_request(messages)) as stream:
        for piece in stream.text_stream:
            yield piece
        final = stream.get_final_message()
    return _text_of(final)


def verdict_line(s: Scenario, d: Decision) -> str:
    """The code-written headline, e.g. "Call $10 · EV $19.34 (9.7 BB)"."""
    return _Session(s, d).verdict


class _Session:
    """Everything one explanation needs: the facts, the verdict, and how to
    build the final Explanation (from Claude or the template)."""

    def __init__(self, s: Scenario, d: Decision):
        self.d = d
        self.facts = build_facts(s, d)
        rec = self.facts["recommendation"]
        self.verdict = rec["play"].capitalize() + f" · EV {rec['ev']}"
        if rec["close_spot"]:
            self.verdict += " · close spot"
        self.messages = [{"role": "user", "content":
                          "FACT SHEET:\n" + json.dumps(self.facts, indent=2)}]
        self.attempts = 0

    def template(self, bad=(), error=None) -> Explanation:
        return Explanation(self.verdict, template_explanation(self.facts), "template",
                           check_passed=True, bad_numbers=list(bad),
                           limitations=self.d.limitations, facts=self.facts,
                           error=error, attempts=self.attempts)

    def claude(self, text: str, first_bad=()) -> Explanation:
        return Explanation(self.verdict, text, "claude", check_passed=True,
                           bad_numbers=list(first_bad), limitations=self.d.limitations,
                           facts=self.facts, attempts=self.attempts)

    def problems(self, text: str) -> tuple[list[str], list[str]]:
        """(bad numbers, problem descriptions) - empty lists = text passed."""
        bad = find_bad_numbers(text, self.facts)
        problems = []
        if bad:
            problems.append("these numbers are not in the fact sheet: " + ", ".join(bad))
        if mentions_other_play(text, self.facts):
            problems.append("it suggests a play other than the recommendation")
        return bad, problems

    def finish(self, client, text: str, content: list) -> Explanation:
        """Check Claude's first answer; one retry with feedback; then the template."""
        bad, problems = self.problems(text)
        if not problems:
            return self.claude(text)
        self.messages += [
            {"role": "assistant", "content": content},
            {"role": "user", "content": "Please rewrite it. Problem: " + "; ".join(problems)
             + ". Use only numbers exactly as written in the fact sheet."},
        ]
        self.attempts = 2
        text, _ = _ask_claude(client, self.messages)
        bad2, problems2 = self.problems(text)
        if problems2:
            return self.template(bad2, error="Claude's text failed the number check twice")
        return self.claude(text, first_bad=bad)


def explain(
    s: Scenario,
    decision: Decision | None = None,
    *,
    client=None,
    use_claude: bool = True,
) -> Explanation:
    """Explain the coach's decision for this scenario (whole answer at once).

    client:     an anthropic.Anthropic() (or a test double). Created if None.
    use_claude: False = skip Claude and use the template (offline / tests).
    """
    session = _Session(s, decision or decide(s))
    if not use_claude:
        return session.template()
    try:
        client = client or _default_client()
        session.attempts = 1
        text, content = _ask_claude(client, session.messages)
        return session.finish(client, text, content)
    except Exception as e:   # no key, network down, refusal, bad response...
        return session.template(error=f"{type(e).__name__}: {e}")


def explain_stream(
    s: Scenario,
    decision: Decision,
    *,
    client=None,
    use_claude: bool = True,
):
    """Same as explain(), but streams Claude's first draft as it's written.

    Yields ("delta", text_piece) while Claude writes, then exactly one
    ("final", Explanation). The final text is ALWAYS checked: if the streamed
    draft fails the number check, the final Explanation carries the retry or
    the template instead, and `replaced` is True so the screen can swap it.
    """
    session = _Session(s, decision)
    if not use_claude:
        yield "final", session.template()
        return
    streamed = False
    try:
        client = client or _default_client()
        session.attempts = 1
        text, content = None, None
        gen = _stream_claude(client, session.messages)
        while True:
            try:
                piece = next(gen)
            except StopIteration as done:
                text, content = done.value
                break
            streamed = True
            yield "delta", piece
        final = session.finish(client, text, content)
        final.replaced = final.source != "claude" or final.body != text
        yield "final", final
    except Exception as e:
        final = session.template(error=f"{type(e).__name__}: {e}")
        final.replaced = streamed
        yield "final", final


if __name__ == "__main__":
    # Demo:  python -m goatev_engine.explain
    # Uses Claude if ANTHROPIC_API_KEY is set (or in GoatEV/.env), otherwise the template.
    from pathlib import Path
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
    demo = Scenario(hero_position="BTN", villain_position="CO", villain_action="open",
                    villain_type="nit", hero_stack=180, villain_stack=180, street="flop",
                    hero_cards=["As", "Kd"], board=["Ah", "7c", "2d"], pot=30, to_call=10)
    result = explain(demo)
    print("VERDICT:", result.verdict)
    print(f"(written by: {result.source}" + (f"; {result.error}" if result.error else "") + ")\n")
    print(result.body)
