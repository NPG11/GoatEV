"use client";

import { useEffect, useState } from "react";
import type { CoachOut } from "@/lib/api";
import { ev, money, optionLabel, pct, type Unit } from "@/lib/format";

interface Props {
  result: CoachOut | null;
  asking: boolean;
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
      <span>
        {seconds < 3 ? "Running the numbers…" : "Writing your explanation…"} {seconds}s
        <br /><span className="hint">The math takes a second or two; the explanation takes 10–20s.</span>
      </span>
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

/** The coach's answer: verdict first, then the why, then every number. */
export default function CoachPanel({ result, asking, errors, unit }: Props) {
  if (asking) return <section className="panel" aria-live="polite"><Thinking /></section>;

  if (errors.length > 0) {
    return (
      <section className="panel" aria-live="polite">
        <h2 className="display">Coach couldn&apos;t answer</h2>
        <ul className="errors">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      </section>
    );
  }

  if (!result) {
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

  const n = result.numbers;
  const facingBet = (result.options.find((o) => o.action === "call")?.amount ?? 0) > 0;
  const best = result.best;

  return (
    <section className="panel" aria-live="polite" aria-labelledby="verdict">
      <div className="verdict">
        <span className="eyebrow">Coach says</span>
        <span id="verdict" className="verdict-main display">{optionLabel(best.action, best.amount, unit)}</span>
        <span className="verdict-ev">Average result: <strong>{ev(best.ev, unit)}</strong> vs folding</span>
        {result.close_spot && <span className="badge badge-close">Close spot</span>}
      </div>

      <div className="meter">
        <Meter label="Your equity" value={n.equity} color="var(--accent)" />
        {facingBet && <Meter label="Needed to call" value={n.pot_odds} color="var(--muted)" />}
      </div>

      <div className="explanation">
        {result.explanation.split(/\n\s*\n/).map((para, i) => <p key={i}>{para}</p>)}
      </div>

      {result.how_sure && <div className="callout"><strong>How sure: </strong>{result.how_sure}</div>}

      <div>
        <span className="eyebrow">Every option</span>
        <table className="options">
          <thead>
            <tr><th>Play</th><th className="num">EV</th><th className="num">They fold</th></tr>
          </thead>
          <tbody>
            {result.options.map((o) => (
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
        <ul>{result.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </details>

      <span className="source">
        {result.explained_by === "claude" ? "Explained by Claude · every number checked against the engine" : "Explained by template"}
        {result.explain_note ? ` · ${result.explain_note}` : ""}
      </span>
    </section>
  );
}
