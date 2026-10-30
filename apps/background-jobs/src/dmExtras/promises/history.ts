import { Duration, Option } from "effect";

export const HISTORY_PROMISE_LOOKBACK = Duration.days(14);

export interface HistoryPromiseOptions {
  readonly messageAtMs: number;
  readonly dueAtMs: Option.Option<number>;
  readonly nowMs: number;
}

export const historyPromiseAllowed = ({ messageAtMs, dueAtMs, nowMs }: HistoryPromiseOptions) =>
  messageAtMs >= nowMs - Duration.toMillis(HISTORY_PROMISE_LOOKBACK) &&
  Option.match(dueAtMs, { onNone: () => true, onSome: (dueAt) => dueAt > nowMs });
