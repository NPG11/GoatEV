"use client";

import { useEffect, useState } from "react";
import type { DecisionEvent, DoneEvent } from "@/lib/api";
import { ev, money, optionLabel, pct, type Unit } from "@/lib/format";

/** What the coach has sent so far: the engine's decision, then the explanation as it streams. */
export interface Answer {
  decision: DecisionEvent;
  draft: string;            // Claude's text so far (not yet checked)
  done: DoneEvent | null;   // set when the final, checked explanation arrives
}

interface Props {
  answer: Answer | null;
  waiting: boolean;         // asked, but the engine's decision hasn't arrived yet
  errors: string[];
  unit: Unit;
}

function Thinking() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="thinking" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>Running the numbers… {seconds}s</span>
    </div>
  );
}

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="meter-row">
      <span>{label}</span>
      <span className="meter-bar"><span style={{ width: `${Math.min(100, value * 100)}%`, background: color }} /></span>
      <strong>{pct(value)}</strong>
    </div>
  );
}

function Explanation({ answer }: { answer: Answer }) {
  const { draft, done } = answer;
  const text = done ? done.explanation : draft;
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim());

  return (
    <div className="explanation">
      {!done && (
        <span className="checking" role="status">
          <span className="spinner small" aria-hidden="true" />
          {draft ? "Coach is writing… numbers get checked when it finishes" : "Coach is starting to write…"}
        </span>
      )}
      {done?.replaced && (
        <div className="callout" role="status">
          The first draft had a number that didn&apos;t match the engine, so it was replaced with this checked version.
        </div>
      )}
      <div aria-live="off">
        {paragraphs.map((para, i) => (
          <p key={i}>
            {para}
            {!done && i === paragraphs.length - 1 && <span className="cursor" aria-hidden="true" />}
          </p>
        ))}
      </div>
    </div>
  );
}

/** The coach's answer: verdict first, then the why (streaming), then every number. */
export default function CoachPanel({ answer, waiting, errors, unit }: Props) {
  if (waiting) return <section className="panel" aria-live="polite"><Thinking /></section>;

  if (errors.length > 0) {
    return (
      <section className="panel" aria-live="polite">
        <h2 className="display">Coach couldn&apos;t answer</h2>
        <ul className="errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      </section>
    );
  }

  if (!answer) {
    return (
      <section className="panel">
        <h2 className="display">Your coach</h2>
        <p className="hint" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>
          Rebuild the spot: tap your cards and the flop on the table, tap a seat to make it the villain,
          then fill in the pot and what you have to call. Hit <strong>Ask coach</strong> for the best play,
          the exact math and a plain-language explanation.
        </p>
      </section>
    );
  }

  const { decision, done } = answer;
  const n = decision.numbers;
  const facingBet = (decision.options.find((o) => o.action === "call")?.amount ?? 0) > 0;
  const best = decision.best;

  return (
    <section className="panel" aria-labelledby="verdict">
      <div className="verdict" aria-live="polite">
        <span className="eyebrow">Coach says</span>
        <span id="verdict" className="verdict-main display">{optionLabel(best.action, best.amount, unit)}</span>
        <span className="verdict-ev">Average result: <strong>{ev(best.ev, unit)}</strong> vs folding</span>
        {decision.close_spot && <span className="badge badge-close">Close spot</span>}
      </div>

      <div className="meter">
        <Meter label="Your equity" value={n.equity} color="var(--accent)" />
        {facingBet && <Meter label="Needed to call" value={n.pot_odds} color="var(--muted)" />}
      </div>

      <Explanation answer={answer} />

      {decision.how_sure && <div className="callout"><strong>How sure: </strong>{decision.how_sure}</div>}

      <div>
        <span className="eyebrow">Every option</span>
        <table className="options">
          <thead>
            <tr><th>Play</th><th className="num">EV</th><th className="num">They fold</th></tr>
          </thead>
          <tbody>
            {decision.options.map((o) => (
              <tr key={`${o.action}-${o.amount}`} className={o.action === best.action && o.amount === best.amount ? "best" : ""}>
                <td>{optionLabel(o.action, o.amount, unit)}</td>
                <td className={`num ${o.ev < 0 ? "neg" : o.ev > 0 ? "pos" : ""}`}>{ev(o.ev, unit)}</td>
                <td className="num">{o.villain_folds == null ? "—" : pct(o.villain_folds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="stat-grid">
        <div className="stat"><span className="eyebrow">SPR</span><strong>{n.spr.toFixed(1)}</strong></div>
        <div className="stat"><span className="eyebrow">Villain range</span><strong>{pct(n.villain_range_pct)}</strong></div>
        <div className="stat"><span className="eyebrow">Usual fold</span><strong>{pct(n.villain_base_fold)}</strong></div>
        {n.implied_odds_bonus > 0 && (
          <div className="stat"><span className="eyebrow">Implied odds</span><strong>{ev(n.implied_odds_bonus, unit)}</strong></div>
        )}
        {n.reverse_implied_penalty > 0 && (
          <div className="stat"><span className="eyebrow">Reverse implied</span><strong>{money(-n.reverse_implied_penalty, unit)}</strong></div>
        )}
      </div>

      <details className="limits">
        <summary>What this coach can&apos;t see yet</summary>
        <ul>{decision.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </details>

      {done && (
        <span className="source">
          {done.explained_by === "claude"
            ? "Explained by Claude · ✓ every number checked against the engine"
            : "Explained by template"}
          {done.explain_note ? ` · ${done.explain_note}` : ""}
        </span>
      )}
    </section>
  );
}
