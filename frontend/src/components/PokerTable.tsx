import type { CSSProperties } from "react";
import PlayingCard from "./PlayingCard";
import type { Position, Street, VillainAction } from "@/lib/api";
import { money, type Unit } from "@/lib/format";

// Seats in clockwise order around a real table, starting at the button.
const TABLE_ORDER: Position[] = ["BTN", "SB", "BB", "UTG", "UTG1", "MP", "LJ", "HJ", "CO"];

// Screen spots, clockwise from bottom-centre (where YOU always sit).
// [x%, y%] on desktop and on phone, from the design canvas.
const SPOTS: { d: [number, number]; m: [number, number] }[] = [
  { d: [50, 93], m: [50, 94] },   // 0: you
  { d: [25, 88], m: [12, 75] },
  { d: [7, 46], m: [9, 48] },
  { d: [26, 8], m: [12, 22] },
  { d: [50, 4], m: [36, 7] },
  { d: [74, 8], m: [64, 7] },
  { d: [92, 30], m: [88, 22] },
  { d: [91, 62], m: [91, 48] },
  { d: [75, 84], m: [88, 74] },
];

const LABEL: Record<Position, string> = {
  UTG: "UTG", UTG1: "UTG+1", MP: "MP", LJ: "LJ", HJ: "HJ", CO: "CO", BTN: "BTN", SB: "SB", BB: "BB",
};

const ACTION_TAG: Record<VillainAction, string> = {
  open: "Opened", call: "Called", "3bet": "3-bet", call_3bet: "Called 3-bet", "4bet": "4-bet", limp: "Limped",
};

/** Which screen spot a seat lands on, so the hero is always at the bottom. */
function spotFor(seat: Position, hero: Position) {
  const i = TABLE_ORDER.indexOf(seat) - TABLE_ORDER.indexOf(hero);
  return SPOTS[(i + 9) % 9];
}

function at(d: [number, number], m: [number, number]): CSSProperties {
  return { "--x": `${d[0]}%`, "--y": `${d[1]}%`, "--mx": `${m[0]}%`, "--my": `${m[1]}%` } as CSSProperties;
}

/** A spot part-way from a seat towards the middle of the table (for chips and the dealer button). */
function towardCenter(spot: { d: [number, number]; m: [number, number] }, t: number, nudge = 0): CSSProperties {
  const mix = (p: [number, number], c: [number, number]): [number, number] =>
    [p[0] + (c[0] - p[0]) * t + nudge, p[1] + (c[1] - p[1]) * t];
  return at(mix(spot.d, [50, 45]), mix(spot.m, [50, 45]));
}

interface Props {
  hero: Position;
  villain: Position;
  villainAction: VillainAction;
  street: Street;
  pot: number;
  toCall: number;
  heroStack: number;
  villainStack: number;
  heroCards: (string | null)[];
  board: (string | null)[];
  unit: Unit;
  villainLabel?: string;            // e.g. "Nit"; defaults to "Villain"
  // Leave these out for a read-only table (Training mode).
  onPickCard?: (target: { kind: "hero" | "board"; index: number }) => void;
  onPickVillain?: (seat: Position) => void;
  onAskCoach?: () => void;
  asking?: boolean;
}

export default function PokerTable(p: Props) {
  const villainSpot = spotFor(p.villain, p.hero);
  const buttonSpot = spotFor("BTN", p.hero);
  const status = p.street === "flop" && p.toCall > 0 ? `Bet ${money(p.toCall, p.unit)}`
    : p.street === "flop" ? "Checked" : ACTION_TAG[p.villainAction];

  return (
    <div className="table-wrap">
      <div className="rail-ring"><div className="felt" /></div>

      <div className="center">
        <span className="center-brand">GOATEV</span>
        <span className="pot-label">TOTAL POT</span>
        <span className="pot-value display">{money(p.pot, p.unit)}</span>
        <div className="board">
          {[0, 1, 2].map((i) => (
            <PlayingCard
              key={i}
              size="board"
              card={p.board[i] ?? null}
              slotName={`Flop card ${i + 1}`}
              emptyText={p.street === "flop" ? "Flop" : ""}
              disabled={p.street !== "flop"}
              onClick={p.onPickCard && (() => p.onPickCard!({ kind: "board", index: i }))}
            />
          ))}
          <div className="card board-size empty" aria-hidden="true">Turn</div>
          <div className="card board-size empty" aria-hidden="true">River</div>
        </div>
        <span className="street-label">{p.street.toUpperCase()}</span>
      </div>

      {TABLE_ORDER.map((seat) => {
        const spot = spotFor(seat, p.hero);
        if (seat === p.hero) {
          return (
            <div key={seat} className="seat hero" style={at(spot.d, spot.m)}>
              <div className="seat-box">
                <div className="seat-avatar">{LABEL[seat]}</div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span className="seat-name">You</span>
                  <span className="seat-stack">{money(p.heroStack, p.unit)}</span>
                </div>
              </div>
            </div>
          );
        }
        if (seat === p.villain) {
          return (
            <div key={seat} className="seat villain" style={at(spot.d, spot.m)}>
              <div className="facedown" role="img" aria-label="Villain holds two cards"><span /><span /></div>
              <div className="seat-box">
                <div className="seat-avatar">{LABEL[seat]}</div>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <span className="seat-name">{p.villainLabel ?? "Villain"}</span>
                  <span className="seat-stack">{money(p.villainStack, p.unit)}</span>
                </div>
              </div>
              <span className="seat-status">{status}</span>
            </div>
          );
        }
        const box = (
          <div className="seat-box">
            <div className="seat-avatar">{LABEL[seat]}</div>
            <span className="seat-tag">FOLDED</span>
          </div>
        );
        return p.onPickVillain ? (
          <button
            key={seat}
            type="button"
            className="seat folded"
            style={at(spot.d, spot.m)}
            onClick={() => p.onPickVillain!(seat)}
            aria-label={`${LABEL[seat]}, folded. Make this seat the villain`}
          >
            {box}
          </button>
        ) : (
          <div key={seat} className="seat folded" style={at(spot.d, spot.m)} aria-label={`${LABEL[seat]}, folded`}>
            {box}
          </div>
        );
      })}

      {/* Hidden on phones (CSS): no room, and the villain's tag already shows the bet */}
      {p.toCall > 0 && (
        <div className="bet-chips" style={towardCenter(villainSpot, 0.42)}>
          <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden="true">
            <ellipse cx="17" cy="19" rx="14" ry="5" fill="#7A0F1C" />
            <ellipse cx="17" cy="16" rx="14" ry="5" fill="#E11D2E" />
            <ellipse cx="17" cy="12" rx="14" ry="5" fill="#B5121F" />
            <ellipse cx="17" cy="9" rx="14" ry="5" fill="#F4F4F5" />
            <ellipse cx="17" cy="9" rx="8" ry="2.6" fill="none" stroke="#E11D2E" strokeWidth="1.6" strokeDasharray="3 2" />
          </svg>
          <span>{money(p.toCall, p.unit)}</span>
        </div>
      )}

      <div className="dealer" style={towardCenter(buttonSpot, 0.1, 10)} aria-label="Dealer button">D</div>

      <div className="hero-cards">
        {[0, 1].map((i) => (
          <PlayingCard
            key={i}
            size="hero"
            card={p.heroCards[i] ?? null}
            slotName={i === 0 ? "Your first card" : "Your second card"}
            emptyText="Your card"
            onClick={p.onPickCard && (() => p.onPickCard!({ kind: "hero", index: i }))}
          />
        ))}
      </div>

      {p.onAskCoach && (
      <button type="button" className="table-coach" onClick={p.onAskCoach} disabled={p.asking}>
        <span className="icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FF6B76" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
            <path d="M12 8.5l.9 1.9 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.5 2.1-.3z" />
          </svg>
        </span>
        Ask coach
      </button>
      )}
    </div>
  );
}
