"use client";

import { POSITIONS, type Position, type Street, type VillainAction, type VillainType } from "@/lib/api";
import { money, type Unit } from "@/lib/format";

export interface HandState {
  heroPosition: Position;
  villainPosition: Position;
  villainType: VillainType;
  villainAction: VillainAction;
  street: Street;
  pot: number;
  toCall: number;
  heroStack: number;
  villainStack: number;
  heroCards: (string | null)[];
  board: (string | null)[];
}

const VILLAIN_TYPES: { key: VillainType; label: string }[] = [
  { key: "unknown", label: "Unknown" },
  { key: "nit", label: "Nit" },
  { key: "calling_station", label: "Calling station" },
  { key: "lag", label: "LAG" },
  { key: "maniac", label: "Maniac" },
];

const ACTIONS: { key: VillainAction; label: string }[] = [
  { key: "open", label: "Opened (raised first)" },
  { key: "limp", label: "Limped" },
  { key: "call", label: "Called a raise" },
  { key: "3bet", label: "3-bet" },
  { key: "call_3bet", label: "Opened, then called a 3-bet" },
  { key: "4bet", label: "4-bet" },
];

const SEAT_LABEL = (p: Position) => (p === "UTG1" ? "UTG+1" : p);

interface Props {
  hand: HandState;
  unit: Unit;
  onChange: (patch: Partial<HandState>) => void;
  onAskCoach: () => void;
  asking: boolean;
  errors: string[];
}

function MoneyField({ id, label, value, unit, onChange }: {
  id: string; label: string; value: number; unit: Unit; onChange: (v: number) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-money">
        <input
          id={id}
          className="input"
          type="number"
          inputMode="decimal"
          min={0}
          step={1}
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
        />
      </div>
      {unit === "bb" && Number.isFinite(value) && <span className="hint">= {money(value, "bb")}</span>}
    </div>
  );
}

/** Everything about the hand that isn't picked on the table itself. */
export default function HandForm({ hand, unit, onChange, onAskCoach, asking, errors }: Props) {
  return (
    <section className="panel" aria-labelledby="hand-title">
      <h2 id="hand-title" className="display">Build the hand</h2>

      <div className="field-row">
        <div className="field">
          <label htmlFor="hero-seat">Your seat</label>
          <select id="hero-seat" className="select" value={hand.heroPosition}
            onChange={(e) => onChange({ heroPosition: e.target.value as Position })}>
            {POSITIONS.map((p) => <option key={p} value={p}>{SEAT_LABEL(p)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="villain-seat">Villain seat</label>
          <select id="villain-seat" className="select" value={hand.villainPosition}
            onChange={(e) => onChange({ villainPosition: e.target.value as Position })}>
            {POSITIONS.filter((p) => p !== hand.heroPosition).map((p) => (
              <option key={p} value={p}>{SEAT_LABEL(p)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <span className="label" id="vtype-label">Villain type</span>
        <div className="chips-group" role="group" aria-labelledby="vtype-label">
          {VILLAIN_TYPES.map((v) => (
            <button key={v.key} type="button" className="chip-btn" aria-pressed={hand.villainType === v.key}
              onClick={() => onChange({ villainType: v.key })}>{v.label}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="villain-action">Villain preflop</label>
        <select id="villain-action" className="select" value={hand.villainAction}
          onChange={(e) => onChange({ villainAction: e.target.value as VillainAction })}>
          {ACTIONS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
        </select>
      </div>

      <div className="field">
        <span className="label" id="street-label">Street</span>
        <div className="chips-group" role="group" aria-labelledby="street-label">
          {(["preflop", "flop"] as Street[]).map((s) => (
            <button key={s} type="button" className="chip-btn" aria-pressed={hand.street === s}
              onClick={() => onChange({ street: s })}>{s === "preflop" ? "Preflop" : "Flop"}</button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <MoneyField id="pot" label="Pot (incl. bet)" value={hand.pot} unit={unit} onChange={(v) => onChange({ pot: v })} />
        <MoneyField id="to-call" label="To call" value={hand.toCall} unit={unit} onChange={(v) => onChange({ toCall: v })} />
      </div>
      <div className="field-row">
        <MoneyField id="hero-stack" label="Your stack" value={hand.heroStack} unit={unit} onChange={(v) => onChange({ heroStack: v })} />
        <MoneyField id="villain-stack" label="Villain stack" value={hand.villainStack} unit={unit} onChange={(v) => onChange({ villainStack: v })} />
      </div>
      <p className="hint" style={{ margin: 0 }}>Amounts in dollars at $1/$2. Stacks are what&apos;s left behind right now.</p>

      {errors.length > 0 && (
        <ul className="errors" aria-live="polite">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}

      <button type="button" className="btn-primary" onClick={onAskCoach} disabled={asking || errors.length > 0}>
        {asking ? "Coach is thinking…" : "Ask coach"}
      </button>
    </section>
  );
}
