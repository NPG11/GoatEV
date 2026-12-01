"use client";

import { useEffect, useRef, useState } from "react";
import AppShell from "@/components/AppShell";
import CoachPanel, { type Answer } from "@/components/CoachPanel";
import PokerTable from "@/components/PokerTable";
import {
  ApiError, VILLAIN_LABEL, dealSpot, streamCoach,
  type DealOut, type OptionOut, type Street, type VillainType,
} from "@/lib/api";
import { ev, money, optionLabel, pct, type Unit } from "@/lib/format";
import { grade, inPlayOrder, type Grade } from "@/lib/grade";

type StreetFilter = Street | "any";
type TypeFilter = VillainType | "any";

interface Stats { hands: number; good: number; small: number; mistakes: number; lostBB: number }
const NO_STATS: Stats = { hands: 0, good: 0, small: 0, mistakes: 0, lostBB: 0 };

const SEAT = (p: string) => (p === "UTG1" ? "UTG+1" : p);

/** One-line story of the spot, e.g. "Nit opened from the CO. Flop: villain bets $8." */
function situation(d: DealOut, unit: Unit): string {
  const h = d.hand;
  const who = `${VILLAIN_LABEL[h.villain_type]} opened from the ${SEAT(h.villain_position)}`;
  if (h.street === "preflop") {
    return `${who}. You're in the ${SEAT(h.hero_position)}, ${money(h.to_call, unit)} to call.`;
  }
  const action = h.to_call > 0 ? `villain bets ${money(h.to_call, unit)}`
    : d.numbers.in_position ? "villain checks to you" : "you're first to act";
  return `${who}, you called in the ${SEAT(h.hero_position)}. On the flop ${action}.`;
}

export default function Training() {
  const [unit, setUnit] = useState<Unit>("bb");
  const [streetFilter, setStreetFilter] = useState<StreetFilter>("any");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("any");

  const [deal, setDeal] = useState<DealOut | null>(null);
  const [dealing, setDealing] = useState(true);
  const [dealErrors, setDealErrors] = useState<string[]>([]);

  const [choice, setChoice] = useState<OptionOut | null>(null);
  const [result, setResult] = useState<Grade | null>(null);
  const [stats, setStats] = useState<Stats>(NO_STATS);

  const [answer, setAnswer] = useState<Answer | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainErrors, setExplainErrors] = useState<string[]>([]);
  const resultRef = useRef<HTMLDivElement>(null);

  function newHand(street = streetFilter, type = typeFilter) {
    setDealing(true);
    setDealErrors([]);
    setChoice(null);
    setResult(null);
    setAnswer(null);
    setExplainErrors([]);
    dealSpot({ street: street === "any" ? null : street, villain_type: type === "any" ? null : type })
      .then(setDeal)
      .catch((e) => setDealErrors(e instanceof ApiError ? e.errors : ["Couldn't deal a hand. Try again."]))
      .finally(() => setDealing(false));
  }

  // Deal the first hand when the page opens.
  useEffect(() => {
    let cancelled = false;
    dealSpot({})
      .then((d) => { if (!cancelled) setDeal(d); })
      .catch((e) => { if (!cancelled) setDealErrors(e instanceof ApiError ? e.errors : ["Couldn't deal a hand."]); })
      .finally(() => { if (!cancelled) setDealing(false); });
    return () => { cancelled = true; };
  }, []);

  function choose(o: OptionOut) {
    if (!deal || choice) return;
    const g = grade(o, deal.options, deal.hand.big_blind);
    setChoice(o);
    setResult(g);
    setStats((s) => ({
      hands: s.hands + 1,
      good: s.good + (g.kind === "best" || g.kind === "close" ? 1 : 0),
      small: s.small + (g.kind === "small" ? 1 : 0),
      mistakes: s.mistakes + (g.kind === "mistake" ? 1 : 0),
      lostBB: s.lostBB + g.lossBB,
    }));
    setTimeout(() => resultRef.current?.focus(), 0);
  }

  async function explain() {
    if (!deal || explaining) return;
    setExplaining(true);
    setExplainErrors([]);
    try {
      await streamCoach(deal.hand, {
        onDecision: (decision) => setAnswer({ decision, draft: "", done: null }),
        onDelta: (text) => setAnswer((a) => (a ? { ...a, draft: a.draft + text } : a)),
        onDone: (done) => setAnswer((a) => (a ? { ...a, done } : a)),
      });
    } catch (e) {
      setExplainErrors(e instanceof ApiError ? e.errors : ["Couldn't reach the coach."]);
    } finally {
      setExplaining(false);
    }
  }

  const h = deal?.hand;
  const bestOption = deal?.best;

  return (
    <AppShell unit={unit} onUnit={setUnit}>
      <div className="page-title">
        <h1 className="display">Training</h1>
        <p>Random spots from live $1/$2. Pick your play, see what it&apos;s worth, learn why.</p>
      </div>

      <div className="workspace">
        <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
          {h && (
            <PokerTable
              hero={h.hero_position}
              villain={h.villain_position}
              villainAction={h.villain_action}
              villainLabel={VILLAIN_LABEL[h.villain_type]}
              street={h.street}
              pot={h.pot}
              toCall={h.to_call}
              heroStack={h.hero_stack}
              villainStack={h.villain_stack}
              heroCards={h.hero_cards}
              board={h.board}
              unit={unit}
            />
          )}

          <section className="panel" aria-labelledby="your-move">
            {dealing && <div className="thinking" role="status"><span className="spinner" aria-hidden="true" />Dealing a hand…</div>}
            {dealErrors.length > 0 && <ul className="errors">{dealErrors.map((e) => <li key={e}>{e}</li>)}</ul>}

            {deal && !dealing && (
              <>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span className="eyebrow" id="your-move">{choice ? "Your answer" : "Your move"}</span>
                  <span style={{ fontSize: 16, color: "var(--text)" }}>{situation(deal, unit)}</span>
                </div>

                <div className="action-grid" role="group" aria-label="Choose your play">
                  {inPlayOrder(deal.options).map((o) => {
                    const picked = choice === o;
                    // best and options arrive as separate JSON copies: compare by value
                    const isBest = !!choice && !!bestOption && o.action === bestOption.action && o.amount === bestOption.amount;
                    return (
                      <button
                        key={`${o.action}-${o.amount}`}
                        type="button"
                        className={`action-btn${o.action === "raise" || o.action === "bet" || o.action === "allin" ? " aggressive" : ""}${picked ? " picked" : ""}${isBest ? " is-best" : ""}`}
                        onClick={() => choose(o)}
                        disabled={!!choice}
                        aria-pressed={picked}
                      >
                        <span>{optionLabel(o.action, o.amount, unit)}</span>
                        {choice && <span className={`action-ev ${o.ev < 0 ? "neg" : o.ev > 0 ? "pos" : ""}`}>{ev(o.ev, unit)}</span>}
                      </button>
                    );
                  })}
                </div>

                {choice && result && (
                  <div ref={resultRef} tabIndex={-1} className={`grade grade-${result.kind}`} aria-live="polite">
                    <span className="grade-title display">
                      {result.kind === "best" || result.kind === "close" ? "✓ " : result.kind === "small" ? "~ " : "✗ "}
                      {result.title}
                    </span>
                    <span>
                      You chose <strong>{optionLabel(choice.action, choice.amount, unit)}</strong>
                      {bestOption && (choice.action !== bestOption.action || choice.amount !== bestOption.amount) && (
                        <> · Coach: <strong>{optionLabel(bestOption.action, bestOption.amount, unit)}</strong></>
                      )}
                    </span>
                    {result.lossBB > 0 && (
                      <span className="hint">Cost vs the best play: {money(result.lossBB * deal.hand.big_blind, unit)} on average</span>
                    )}
                    <span className="hint">
                      Your equity {pct(deal.numbers.equity)}
                      {deal.hand.to_call > 0 ? ` · needed to call ${pct(deal.numbers.pot_odds)}` : ""}
                      {` · ${deal.numbers.villain_type} range ${pct(deal.numbers.villain_range_pct)}`}
                    </span>
                    {deal.close_spot && <span className="badge badge-close">Close spot</span>}
                    <div className="grade-actions">
                      <button type="button" className="btn-ghost" onClick={explain} disabled={explaining || !!answer}>
                        {explaining ? "Coach is explaining…" : "Why? Ask the coach"}
                      </button>
                      <button type="button" className="btn-primary" style={{ width: "auto", padding: "12px 22px" }} onClick={() => newHand()}>
                        Next hand →
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="panel" aria-labelledby="filters-title">
            <h2 id="filters-title" className="display">Drill settings</h2>
            <div className="field">
              <span className="label" id="street-filter">Street</span>
              <div className="chips-group" role="group" aria-labelledby="street-filter">
                {(["any", "preflop", "flop"] as StreetFilter[]).map((s) => (
                  <button key={s} type="button" className="chip-btn" aria-pressed={streetFilter === s}
                    onClick={() => { setStreetFilter(s); newHand(s, typeFilter); }}>
                    {s === "any" ? "Any" : s === "preflop" ? "Preflop" : "Flop"}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="label" id="type-filter">Villain type</span>
              <div className="chips-group" role="group" aria-labelledby="type-filter">
                {(["any", "unknown", "nit", "calling_station", "lag", "maniac"] as TypeFilter[]).map((t) => (
                  <button key={t} type="button" className="chip-btn" aria-pressed={typeFilter === t}
                    onClick={() => { setTypeFilter(t); newHand(streetFilter, t); }}>
                    {t === "any" ? "Any" : VILLAIN_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby="stats-title">
            <h2 id="stats-title" className="display">This session</h2>
            <div className="stat-grid">
              <div className="stat"><span className="eyebrow">Hands</span><strong>{stats.hands}</strong></div>
              <div className="stat"><span className="eyebrow">Good plays</span><strong>{stats.hands ? pct(stats.good / stats.hands) : "—"}</strong></div>
              <div className="stat"><span className="eyebrow">Mistakes</span><strong>{stats.mistakes}</strong></div>
              <div className="stat"><span className="eyebrow">EV lost</span><strong>{money(stats.lostBB * 2, unit)}</strong></div>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Good = the best play or within 0.5 BB of it. Small mistake = under 2 BB. Stats reset when you leave the page.
            </p>
          </section>

          {(answer || explaining || explainErrors.length > 0) && (
            <CoachPanel answer={answer} waiting={explaining && !answer} errors={explainErrors} unit={unit} />
          )}
        </div>
      </div>
    </AppShell>
  );
}
