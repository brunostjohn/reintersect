import type { Prng } from "@reintersect/chat-structuring/script";
import { Array } from "effect";
import { DAY_MS, HOUR_MS, LOCAL_UTC_OFFSET_HOURS, MINUTE_MS } from "./calibration";

const OFFSET_MS = LOCAL_UTC_OFFSET_HOURS * HOUR_MS;

export const localDayStart = (nowMs: number, daysAgo: number) =>
  Math.floor((nowMs + OFFSET_MS) / DAY_MS) * DAY_MS - daysAgo * DAY_MS - OFFSET_MS;

export const isoWeekday = (utcMs: number) =>
  ((new Date(utcMs + OFFSET_MS).getUTCDay() + 6) % 7) + 1;

export interface MomentOptions {
  readonly prng: Prng;
  readonly nowMs: number;
  readonly days: number;
  readonly weekdayWeights: ReadonlyArray<number>;
  readonly hourWeights: ReadonlyArray<number>;
}

export const weightedMoment = ({
  prng,
  nowMs,
  days,
  weekdayWeights,
  hourWeights,
}: MomentOptions) => {
  const daysAgo = prng.weighted(
    Array.range(0, Math.max(0, days - 1)),
    (candidate) => weekdayWeights[isoWeekday(localDayStart(nowMs, candidate)) - 1] ?? 0,
  );
  const hour = prng.weighted(Array.range(0, 23), (candidate) => hourWeights[candidate] ?? 0);
  const moment = localDayStart(nowMs, daysAgo) + hour * HOUR_MS + prng.int(0, 59) * MINUTE_MS;

  return moment < nowMs ? moment : nowMs - prng.int(5, 90) * MINUTE_MS;
};
