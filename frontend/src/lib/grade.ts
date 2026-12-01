import type { OptionOut } from "./api";

// Grading a training answer by how much EV it gave up versus the best play.
// The thresholds are in big blinds so they mean the same at any stakes.
export const CLOSE_BB = 0.5;     // within this = as good as the best play (same rule the coach uses)
export const SMALL_BB = 2;       // under this = small mistake

export type GradeKind = "best" | "close" | "small" | "mistake";

export interface Grade {
  kind: GradeKind;
  lossBB: number;                // EV given up, in big blinds (0 for the best play)
  title: string;
}

export function grade(chosen: OptionOut, options: OptionOut[], bigBlind = 2): Grade {
  const topEv = Math.max(...options.map((o) => o.ev));
  const lossBB = Math.max(0, (topEv - chosen.ev) / bigBlind);
  if (lossBB === 0) return { kind: "best", lossBB, title: "Best play" };
  if (lossBB < CLOSE_BB) return { kind: "close", lossBB, title: "Close enough" };
  if (lossBB < SMALL_BB) return { kind: "small", lossBB, title: "Small mistake" };
  return { kind: "mistake", lossBB, title: "Mistake" };
}

/** Natural button order: fold, check, call, then bets/raises by size, all-in last. */
export function inPlayOrder(options: OptionOut[]): OptionOut[] {
  const rank: Record<string, number> = { fold: 0, check: 1, call: 2, bet: 3, raise: 4, allin: 5 };
  return [...options].sort((a, b) => rank[a.action] - rank[b.action] || a.amount - b.amount);
}
