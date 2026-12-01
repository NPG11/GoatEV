import { SUIT_COLOR, SUIT_PATH, cardLabel, rankText, type Suit } from "@/lib/cards";

interface Props {
  card: string | null;
  size: "board" | "hero";
  onClick?: () => void;
  emptyText?: string;
  /** Accessible name for the slot, e.g. "Your first card". */
  slotName?: string;
  disabled?: boolean;
}

function Suit({ suit, size }: { suit: Suit; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SUIT_PATH[suit]} fill={SUIT_COLOR[suit]} />
    </svg>
  );
}

/** A face-up card, or a dashed empty slot. Clickable when onClick is given. */
export default function PlayingCard({ card, size, onClick, emptyText = "Add", slotName, disabled }: Props) {
  const sizeClass = size === "hero" ? "hero-size" : "board-size";
  const small = size === "hero" ? 18 : 16;
  const big = size === "hero" ? 54 : 46;

  const face = card ? (
    <>
      <span className="corner">
        <span className="rank" style={{ color: SUIT_COLOR[card[1] as Suit] }}>{rankText(card)}</span>
        <Suit suit={card[1] as Suit} size={small} />
      </span>
      <span className="pip"><Suit suit={card[1] as Suit} size={big} /></span>
    </>
  ) : (
    <>
      {/* Only empty slots you can click get a "+" */}
      {onClick && !disabled && (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      )}
      <span>{emptyText}</span>
    </>
  );

  const className = `card ${sizeClass}${card ? "" : " empty"}${disabled ? " locked" : ""}`;
  const emptyName = onClick && !disabled ? "empty, choose a card" : "empty";
  const name = `${slotName ? slotName + ": " : ""}${card ? cardLabel(card) : emptyName}`;

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} disabled={disabled} aria-label={name}>
        {face}
      </button>
    );
  }
  return <div className={className} role="img" aria-label={name}>{face}</div>;
}
