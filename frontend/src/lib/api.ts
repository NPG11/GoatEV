// Talks to GoatEV's own API (the FastAPI server in /api).
// Shapes mirror api/app/schemas.py.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const POSITIONS = ["UTG", "UTG1", "MP", "LJ", "HJ", "CO", "BTN", "SB", "BB"] as const;
export type Position = (typeof POSITIONS)[number];

export type VillainType = "unknown" | "nit" | "calling_station" | "lag" | "maniac";
export const VILLAIN_LABEL: Record<VillainType, string> = {
  unknown: "Unknown", nit: "Nit", calling_station: "Calling station", lag: "LAG", maniac: "Maniac",
};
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
    in_position: boolean;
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

// ---------------------------------------------------------------------------
// Streaming: /coach/stream sends Server-Sent Events
//   decision -> verdict, options, numbers (from the engine, ~1-2s)
//   delta    -> a piece of Claude's explanation (many of these)
//   done     -> the final, number-checked explanation
// ---------------------------------------------------------------------------

type ExplanationFields = "verdict" | "explanation" | "explained_by" | "explain_note" | "claude_attempts";
export type DecisionEvent = Omit<CoachOut, ExplanationFields> & { verdict: string };
export type DoneEvent = Pick<CoachOut, ExplanationFields> & { replaced: boolean };

export interface StreamHandlers {
  onDecision: (d: DecisionEvent) => void;
  onDelta: (text: string) => void;
  onDone: (d: DoneEvent) => void;
}

/** POST the hand and call the handlers as each event arrives.
 *  (The browser's EventSource only does GET, so we read the stream ourselves.) */
export async function streamCoach(hand: CoachIn, on: StreamHandlers, signal?: AbortSignal): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/coach/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(hand),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError([`Can't reach the coach server at ${API_URL}. Is it running?`]);
  }
  if (!res.ok || !res.body) {
    throw new ApiError(errorsFrom(await res.json().catch(() => null)));
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let gotDone = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    // Events are separated by a blank line; the last piece may be incomplete.
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (!data) continue;
      const payload = JSON.parse(data);
      if (event === "decision") on.onDecision(payload);
      else if (event === "delta") on.onDelta(payload.text);
      else if (event === "done") { gotDone = true; on.onDone(payload); }
    }
  }
  if (!gotDone) throw new ApiError(["The connection dropped before the coach finished. Try again."]);
}

export const validateHand = (hand: HandIn, signal?: AbortSignal) =>
  post<ValidateOut>("/validate", hand, signal);

// ---------------------------------------------------------------------------
// Training mode
// ---------------------------------------------------------------------------

export interface DealIn {
  street?: Street | null;
  villain_type?: VillainType | null;
  seed?: number | null;
}

/** A practice spot plus the engine's answer (kept hidden until the player chooses). */
export type DealOut = Omit<CoachOut, "explanation" | "explained_by" | "explain_note" | "claude_attempts"> & {
  hand: HandIn;
};

export const dealSpot = (filters: DealIn, signal?: AbortSignal) =>
  post<DealOut>("/training/deal", filters, signal);
