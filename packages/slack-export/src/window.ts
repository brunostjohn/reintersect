import type { ImportWindow, SlackHistoryWindowDays } from "./types.ts";
import { Option } from "effect";

const DAY_MS = 86_400_000;

export const tsToMs = (ts: string) => {
  const [seconds = "0", fraction = ""] = ts.split(".");

  return Number(seconds) * 1000 + Number(fraction.padEnd(3, "0").slice(0, 3));
};

const dateStartMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

interface ComputeWindowOptions {
  readonly newestDate: Option.Option<string>;
  readonly fallbackMs: number;
  readonly windowDays: SlackHistoryWindowDays;
}

export const computeWindow = ({
  newestDate,
  fallbackMs,
  windowDays,
}: ComputeWindowOptions): ImportWindow => {
  const newestDayEndMs = Option.match(newestDate, {
    onNone: () => fallbackMs,
    onSome: (date) => dateStartMs(date) + DAY_MS,
  });

  return {
    startMs: newestDayEndMs - windowDays * DAY_MS,
    endMs: Option.isSome(newestDate) ? newestDayEndMs + DAY_MS : newestDayEndMs,
    windowDays,
  };
};

export const isInWindow = (ms: number, window: ImportWindow) =>
  ms >= window.startMs && ms < window.endMs;

export const dayFileMayOverlap = (date: string, window: ImportWindow) => {
  const startMs = dateStartMs(date);

  return startMs - DAY_MS < window.endMs && startMs + 2 * DAY_MS > window.startMs;
};
