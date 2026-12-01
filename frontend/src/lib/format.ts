// Every amount is stored in dollars (chips). The BB/Chips toggle only changes how it's shown.

export type Unit = "bb" | "chips";

function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/** 10 -> "$10" or "5 BB" (at $1/$2). Negative EVs keep their sign. */
export function money(dollars: number, unit: Unit, bigBlind = 2): string {
  const sign = dollars < 0 ? "-" : "";
  const abs = Math.abs(dollars);
  return unit === "chips" ? `${sign}$${trim(abs)}` : `${sign}${trim(abs / bigBlind)} BB`;
}

/** EV with an explicit + sign: "+$19.34" / "+9.67 BB". */
export function ev(dollars: number, unit: Unit, bigBlind = 2): string {
  const text = money(Math.round(dollars * 100) / 100, unit, bigBlind);
  return dollars > 0 ? `+${text}` : text;
}

export function pct(x: number | null | undefined): string {
  return x == null ? "—" : `${Math.round(x * 100)}%`;
}

const ACTION_VERB: Record<string, string> = {
  fold: "Fold", check: "Check", call: "Call", bet: "Bet", raise: "Raise to", allin: "All-in",
};

/** "Raise to $30" / "Raise to 15 BB" / "Fold". */
export function optionLabel(action: string, amount: number, unit: Unit, bigBlind = 2): string {
  const verb = ACTION_VERB[action] ?? action;
  return action === "fold" || action === "check" ? verb : `${verb} ${money(amount, unit, bigBlind)}`;
}
