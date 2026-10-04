import type { ChatImportHistoryWindowDays, ImportWindow } from "./types.ts";
import { Option } from "effect";

const DAY_MS = 86_400_000;

const dateStartMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

interface ComputeWindowOptions {
  readonly newestDate: Option.Option<string>;
  readonly fallbackMs: number;
  readonly windowDays: ChatImportHistoryWindowDays;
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
