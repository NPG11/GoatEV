// Cards are written the same way as the engine: rank + suit, e.g. "As", "Td", "7c".

export const RANKS = ["A", "K", "Q", "J", "T", "9", "8", "7", "6", "5", "4", "3", "2"] as const;
export const SUITS = ["s", "h", "d", "c"] as const;
export type Suit = (typeof SUITS)[number];

// Suit shapes from the GoatEV design canvas (24x24 viewBox).
export const SUIT_PATH: Record<Suit, string> = {
  s: "M12 2C9 6 3 9.5 3 14a4.5 4.5 0 0 0 7.6 3.3c-.3 1.9-1 3.3-2.3 4.7h7.4c-1.3-1.4-2-2.8-2.3-4.7A4.5 4.5 0 0 0 21 14c0-4.5-6-8-9-12z",
  h: "M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.7 1.2 5.4 3.2 1.7-2 3.3-3.2 5.4-3.2 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z",
  d: "M12 2 L20 12 L12 22 L4 12 Z",
  c: "M12 2.5a4 4 0 0 0-3.9 4.9A4 4 0 1 0 10 15c-.3 2.6-1 4.4-2.4 6.5h8.8c-1.4-2.1-2.1-3.9-2.4-6.5a4 4 0 1 0 1.9-7.6A4 4 0 0 0 12 2.5z",
};

export const SUIT_COLOR: Record<Suit, string> = {
  s: "#111114",
  h: "#D7192B",
  d: "#D7192B",
  c: "#111114",
};

const RANK_NAME: Record<string, string> = {
  A: "Ace", K: "King", Q: "Queen", J: "Jack", T: "Ten", "9": "Nine", "8": "Eight",
  "7": "Seven", "6": "Six", "5": "Five", "4": "Four", "3": "Three", "2": "Two",
};
const SUIT_NAME: Record<Suit, string> = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" };

export function cardLabel(card: string): string {
  return `${RANK_NAME[card[0]]} of ${SUIT_NAME[card[1] as Suit]}`;
}

/** What to print in the corner: "T" reads better as "10". */
export function rankText(card: string): string {
  return card[0] === "T" ? "10" : card[0];
}

export const ALL_CARDS: string[] = SUITS.flatMap((s) => RANKS.map((r) => r + s));
