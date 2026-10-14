import { Array, Option, pipe } from "effect";

export interface QuantileCurve {
  readonly levels: Array.NonEmptyReadonlyArray<number>;
  readonly values: Array.NonEmptyReadonlyArray<number>;
}

export const DEFAULT_HISTORY_DAYS = 42;
export const LOADTEST_HISTORY_DAYS = 90;
export const LOCAL_UTC_OFFSET_HOURS = 1;
export const SEED_TIME_ZONE = "Europe/Dublin";
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const MINUTE_MS = 60_000;

export const CIRCLE_WEEKDAY_WEIGHTS = [0.158, 0.162, 0.217, 0.149, 0.226, 0.021, 0.067] as const;
export const DM_WEEKDAY_WEIGHTS = [0.072, 0.12, 0.131, 0.148, 0.51, 0.017, 0.003] as const;
export const AGENT_WEEKDAY_WEIGHTS = [0.138, 0.106, 0.215, 0.21, 0.208, 0.084, 0.039] as const;

export const CIRCLE_HOUR_WEIGHTS = [
  0.003, 0.001, 0.006, 0.013, 0.01, 0.012, 0.008, 0.034, 0.048, 0.045, 0.054, 0.08, 0.085, 0.097,
  0.094, 0.115, 0.089, 0.071, 0.043, 0.048, 0.016, 0.012, 0.013, 0.003,
] as const;

export const DM_HOUR_WEIGHTS = [
  0.001, 0.001, 0.001, 0.001, 0.001, 0.003, 0.003, 0.039, 0.078, 0.006, 0.095, 0.12, 0.025, 0.34,
  0.106, 0.117, 0.003, 0.008, 0.031, 0.011, 0.003, 0.003, 0.008, 0.003,
] as const;

export const AGENT_HOUR_WEIGHTS = [
  0.009, 0.021, 0.015, 0.008, 0.007, 0.011, 0.011, 0.009, 0.054, 0.049, 0.057, 0.047, 0.097, 0.104,
  0.122, 0.082, 0.062, 0.067, 0.029, 0.046, 0.037, 0.024, 0.019, 0.014,
] as const;

export const DM_GAP_SECONDS: QuantileCurve = {
  levels: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1],
  values: [1, 2.4, 3.9, 6.2, 9.6, 14.4, 20.9, 37.6, 112.3, 1394.7, 10_828, 202_700, 400_000],
};

export const DM_MESSAGES_PER_PAIR: QuantileCurve = {
  levels: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1],
  values: [2, 2, 3, 6, 14, 40, 90],
};

export const AGENT_TURNS_PER_CONVERSATION: QuantileCurve = {
  levels: [0, 0.25, 0.5, 0.75, 0.9, 0.99, 1],
  values: [1, 1, 2, 5, 11, 31, 40],
};

export const AGENT_PROMPT_GAP_SECONDS: QuantileCurve = {
  levels: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1],
  values: [20, 47, 118, 272, 793, 3921, 20_000],
};

export const AGENT_TURN_SECONDS: QuantileCurve = {
  levels: [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1],
  values: [4, 8.4, 26.5, 77.1, 185.3, 488.1, 2670],
};

export const AGENT_CONVERSATION_TYPE_WEIGHTS = [
  ["reintersect", 0.76],
  ["claudeCode", 0.22],
  ["codex", 0.02],
] as const;

export const AGENT_REASONING_WEIGHTS = [
  ["xhigh", 0.62],
  ["high", 0.18],
  ["medium", 0.12],
  ["low", 0.08],
] as const;

export const AGENT_ANTHROPIC_SHARE = 0.6;
export const AGENT_EXECUTE_SHARE = 0.235;
export const AGENT_SHARED_TO_CIRCLE_SHARE = 0.27;
export const AGENT_ARCHIVED_SHARE = 0.02;
export const AGENT_ERROR_SHARE = 0.045;

export const DECISIONS_PER_CIRCLE_PER_30_DAYS = 0.57;
export const HOURS_TO_DECISION: QuantileCurve = {
  levels: [0, 0.25, 0.5, 0.75, 1],
  values: [0.4, 1.4, 23.8, 72, 160],
};

export const CALLS_PER_BUSY_CIRCLE_PER_30_DAYS = 1;
export const CALL_DURATION_MINUTES: QuantileCurve = {
  levels: [0, 0.25, 0.5, 0.75, 1],
  values: [6, 12.2, 30, 51.3, 105],
};

export const PANE_REPLY_PERCENT = 13;

export const quantileAt = ({ levels, values }: QuantileCurve, level: number) =>
  pipe(
    Array.findFirstIndex(levels, (candidate) => candidate >= level),
    Option.match({
      onNone: () => Array.lastNonEmpty(values),
      onSome: (index) => {
        if (index === 0) return Array.headNonEmpty(values);

        const lowLevel = Array.unsafeGet(levels, index - 1);
        const highLevel = Array.unsafeGet(levels, index);
        const low = Array.unsafeGet(values, index - 1);
        const high = Array.unsafeGet(values, index);

        return low + ((high - low) * (level - lowLevel)) / (highLevel - lowLevel);
      },
    }),
  );
