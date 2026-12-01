"use client";

import { useEffect, useMemo, useState } from "react";
import CardPicker from "@/components/CardPicker";
import CoachPanel, { type Answer } from "@/components/CoachPanel";
import HandForm, { type HandState } from "@/components/HandForm";
import PokerTable from "@/components/PokerTable";
import { ApiError, streamCoach, validateHand, type HandIn, type Position } from "@/lib/api";
import type { Unit } from "@/lib/format";

// Starts on a real example so the screen isn't empty.
const START: HandState = {
  heroPosition: "BTN",
  villainPosition: "CO",
  villainType: "nit",
  villainAction: "open",
  street: "flop",
  pot: 30,
  toCall: 10,
  heroStack: 180,
  villainStack: 180,
  heroCards: ["As", "Kd"],
  board: ["Ah", "7c", "2d"],
};

type PickTarget = { kind: "hero" | "board"; index: number };

function toRequest(h: HandState): HandIn {
  return {
    hero_position: h.heroPosition,
    villain_position: h.villainPosition,
    villain_type: h.villainType,
    villain_action: h.villainAction,
    hero_stack: h.heroStack,
    villain_stack: h.villainStack,
    hero_cards: h.heroCards.filter((c): c is string => !!c),
    board: h.street === "flop" ? h.board.filter((c): c is string => !!c) : [],
    street: h.street,
    pot: h.pot,
    to_call: h.toCall,
    small_blind: 1,
    big_blind: 2,
  };
}

/** Problems we can spot without asking the server. */
function quickErrors(h: HandState): string[] {
  const e: string[] = [];
  if (h.heroCards.some((c) => !c)) e.push("Pick both of your cards (tap them on the table).");
  if (h.street === "flop" && h.board.some((c) => !c)) e.push("Pick all three flop cards (tap the board).");
  for (const [k, v] of Object.entries({ pot: h.pot, "To call": h.toCall, "Your stack": h.heroStack, "Villain stack": h.villainStack })) {
    if (!Number.isFinite(v)) e.push(`${k[0].toUpperCase() + k.slice(1)} needs a number.`);
  }
  return e;
}

export default function Home() {
  const [hand, setHand] = useState<HandState>(START);
  const [unit, setUnit] = useState<Unit>("chips");
  const [picking, setPicking] = useState<PickTarget | null>(null);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);          // from click until the explanation is done
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [answerFor, setAnswerFor] = useState<string | null>(null);
  const [coachErrors, setCoachErrors] = useState<string[]>([]);

  const localErrors = quickErrors(hand);
  const request = useMemo(() => toRequest(hand), [hand]);
  const requestKey = JSON.stringify(request);

  // Ask the server to check the hand, 400ms after the last edit.
  useEffect(() => {
    if (localErrors.length > 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      validateHand(request, controller.signal)
        .then((r) => setServerErrors(r.errors))
        .catch((e) => { if (e instanceof ApiError) setServerErrors(e.errors); });
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
    // requestKey captures every field of the request
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, localErrors.length]);

  const errors = localErrors.length > 0 ? localErrors : serverErrors;

  function update(patch: Partial<HandState>) {
    setHand((h) => {
      const next = { ...h, ...patch };
      // Hero and villain can't share a seat: move the villain somewhere else.
      if (next.villainPosition === next.heroPosition) {
        next.villainPosition = (["CO", "BTN", "BB"] as Position[]).find((p) => p !== next.heroPosition)!;
      }
      if (patch.street === "preflop") next.board = [null, null, null];
      return next;
    });
  }

  async function onAskCoach() {
    if (errors.length > 0 || asking) return;
    setAsking(true);
    setCoachErrors([]);
    setAnswer(null);
    setAnswerFor(requestKey);
    try {
      await streamCoach(request, {
        // 1. the engine's decision: show the verdict and numbers right away
        onDecision: (decision) => setAnswer({ decision, draft: "", done: null }),
        // 2. Claude's words as they're written
        onDelta: (text) => setAnswer((a) => (a ? { ...a, draft: a.draft + text } : a)),
        // 3. the final, checked explanation (may replace the draft)
        onDone: (done) => setAnswer((a) => (a ? { ...a, done } : a)),
      });
    } catch (e) {
      setCoachErrors(e instanceof ApiError ? e.errors : ["Something went wrong. Try again."]);
    } finally {
      setAsking(false);
    }
  }

  const used = new Set([...hand.heroCards, ...hand.board].filter((c): c is string => !!c));
  const pickCurrent = picking ? (picking.kind === "hero" ? hand.heroCards : hand.board)[picking.index] : null;

  function onPick(card: string | null) {
    if (!picking) return;
    const key = picking.kind === "hero" ? "heroCards" : "board";
    const list = [...hand[key]];
    list[picking.index] = card;
    update({ [key]: list } as Partial<HandState>);
    // After picking, jump to the next empty slot of the same kind.
    const nextEmpty = list.findIndex((c, i) => !c && i > picking.index);
    setPicking(card && nextEmpty >= 0 ? { ...picking, index: nextEmpty } : null);
  }

  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <div className="rail-logo" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 2C9 6 3 9.5 3 14a4.5 4.5 0 0 0 7.6 3.3c-.3 1.9-1 3.3-2.3 4.7h7.4c-1.3-1.4-2-2.8-2.3-4.7A4.5 4.5 0 0 0 21 14c0-4.5-6-8-9-12z" fill="#FFF" /></svg>
        </div>
        <button type="button" className="rail-btn" aria-label="Scenario builder" aria-current="page">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 7v10M7 12h10" /><rect x="3" y="3" width="18" height="18" rx="5" /></svg>
        </button>
        <button type="button" className="rail-btn" aria-label="Training (coming soon)" disabled>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="6" /><rect x="8" y="10" width="8" height="4" rx="2" /></svg>
        </button>
        <button type="button" className="rail-btn" aria-label="Hand history (coming soon)" disabled>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v4h4" /><path d="M12 8v4l3 2" /></svg>
        </button>
      </nav>

      <main className="main">
        <header className="topbar">
          <div className="brand">
            <span className="brand-name display">Goat<span>EV</span></span>
            <span className="eyebrow">Poker coach</span>
          </div>
          <div className="segmented" role="group" aria-label="Show amounts in">
            <button type="button" aria-pressed={unit === "bb"} onClick={() => setUnit("bb")}>BB</button>
            <button type="button" aria-pressed={unit === "chips"} onClick={() => setUnit("chips")}>Chips</button>
          </div>
        </header>

        <div className="page-title">
          <h1 className="display">Scenario builder</h1>
          <p>9-max · No-limit Hold&apos;em · Cash · $1/$2 · Rebuild a hand from your session and ask the coach.</p>
        </div>

        <div className="workspace">
          <div style={{ display: "flex", flexDirection: "column", gap: 24, minWidth: 0 }}>
            <PokerTable
              hero={hand.heroPosition}
              villain={hand.villainPosition}
              villainAction={hand.villainAction}
              street={hand.street}
              pot={hand.pot}
              toCall={hand.toCall}
              heroStack={hand.heroStack}
              villainStack={hand.villainStack}
              heroCards={hand.heroCards}
              board={hand.board}
              unit={unit}
              onPickCard={setPicking}
              onPickVillain={(seat) => update({ villainPosition: seat })}
              onAskCoach={onAskCoach}
              asking={asking}
            />
            <HandForm hand={hand} unit={unit} onChange={update} onAskCoach={onAskCoach} asking={asking} errors={errors} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {answer && answerFor !== requestKey && !asking && (
              <div className="callout" role="status">You changed the hand. Ask the coach again to update this answer.</div>
            )}
            <CoachPanel answer={answer} waiting={asking && !answer} errors={coachErrors} unit={unit} />
          </div>
        </div>

        <footer className="footer">
          <span>No real money. Just better decisions.</span>
          <span>Blinds $1 / $2 · 1 BB = $2</span>
        </footer>
      </main>

      {picking && (
        <CardPicker
          title={picking.kind === "hero" ? `Your card ${picking.index + 1}` : `Flop card ${picking.index + 1}`}
          current={pickCurrent ?? null}
          used={used}
          onPick={onPick}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
