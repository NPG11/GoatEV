// Talks to GoatEV's own API (the FastAPI server in /api).
// Shapes mirror api/app/schemas.py.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const POSITIONS = ["UTG", "UTG1", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type Position = (typeof POSITIONS)[number];

export type VillainType = "unknown" | "nit" | "calling_station" | "lag" | "maniac";
export type VillainAction = "open" | "call" | "3bet" | "call_3bet" | "4bet" | "limp";
export type Street = "preflop" | "flop";

export interface HandIn {
  hero_position: Position;
  villain_position: Position;
  villain_type: VillainType;
  villain_action: VillainAction;
  hero_stack: number;
  villain_stack: number;
  hero_cards: string[];
  board: string[];
  street: Street;
  pot: number;
  to_call: number;
  small_blind: number;
  big_blind: number;
}

export interface CoachIn extends HandIn {
  fold_override?: number | null;
  explain_with_claude?: boolean;
}

export interface OptionOut {
  action: "fold" | "check" | "call" | "bet" | "raise" | "allin";
  label: string;
  amount: number;
  amount_bb: number;
  ev: number;
  ev_bb: number;
  villain_folds: number | null;
  equity_when_called: number | null;
  folds_needed_for_bluff: number | null;
  villain_reraises: number | null;
  answer_to_reraise: string | null;
}

export interface CoachOut {
  verdict: string;
  best: OptionOut;
  close_spot: boolean;
  options: OptionOut[];
  numbers: {
    equity: number;
    pot_odds: number;
    spr: number;
    villain_range_pct: number;
    villain_combos: number;
    villain_base_fold: number;
    villain_max_fold: number;
    villain_type: string;
    realization: number;
    implied_odds_bonus: number;
    reverse_implied_penalty: number;
    [key: string]: unknown;
  };
  how_sure: string | null;
  explanation: string;
  explained_by: "claude" | "template";
  explain_note: string | null;
  claude_attempts: number;
  limitations: string[];
}

export interface ValidateOut {
  valid: boolean;
  errors: string[];
}

/** Turns FastAPI's error bodies into readable sentences. */
function errorsFrom(body: unknown): string[] {
  const detail = (body as { detail?: unknown })?.detail;
  if (detail && typeof detail === "object" && "errors" in detail) {
    return (detail as { errors: string[] }).errors;
  }
  if (Array.isArray(detail)) {
    // pydantic: [{loc: ["body", "pot"], msg: "..."}]
    return detail.map((d: { loc?: unknown[]; msg?: string }) =>
      `${(d.loc ?? []).slice(1).join(".")}: ${d.msg ?? "invalid"}`);
  }
  return ["Something went wrong talking to the coach."];
}

export class ApiError extends Error {
  constructor(public errors: string[]) {
    super(errors.join("; "));
  }
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError([`Can't reach the coach server at ${API_URL}. Is it running?`]);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(errorsFrom(data));
  return data as T;
}

export const askCoach = (hand: CoachIn, signal?: AbortSignal) =>
  post<CoachOut>("/coach", hand, signal);

export const validateHand = (hand: HandIn, signal?: AbortSignal) =>
  post<ValidateOut>("/validate", hand, signal);
