"use client";

import { useEffect, useRef } from "react";
import { RANKS, SUITS, SUIT_COLOR, SUIT_PATH, cardLabel, rankText } from "@/lib/cards";

interface Props {
  title: string;
  current: string | null;
  used: Set<string>;          // cards already on the table (can't pick twice)
  onPick: (card: string | null) => void;
  onClose: () => void;
}

/** A 52-card grid. Cards already in use are disabled. */
export default function CardPicker({ title, current, used, onPick, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Move keyboard focus into the dialog when it opens (Escape is handled on the dialog itself).
    dialogRef.current?.focus();
  }, []);

  return (
    <div className="overlay" onClick={onClose}>
      <div
        ref={dialogRef}
        className="panel picker"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
      >
        <h2 className="display">{title}</h2>
        {SUITS.map((s) => (
          <div key={s} className="picker-grid">
            {RANKS.map((r) => {
              const card = r + s;
              const taken = used.has(card) && card !== current;
              return (
                <button
                  key={card}
                  type="button"
                  className="pick"
                  style={{ color: SUIT_COLOR[s] }}
                  disabled={taken}
                  aria-pressed={card === current}
                  aria-label={`${cardLabel(card)}${taken ? " (already used)" : ""}`}
                  onClick={() => onPick(card)}
                >
                  <span>{rankText(card)}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                    <path d={SUIT_PATH[s]} fill={SUIT_COLOR[s]} />
                  </svg>
                </button>
              );
            })}
          </div>
        ))}
        <div className="picker-actions">
          {current && <button type="button" className="btn-ghost" onClick={() => onPick(null)}>Clear card</button>}
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
