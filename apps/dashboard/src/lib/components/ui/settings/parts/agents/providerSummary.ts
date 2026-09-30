import type { AccountMeter, AccountUsage, MeterWindow } from "./accountUsage";
import type { ProviderRow } from "./providerRow";
import { Array, Number, Option, Order } from "effect";
import { isReadyStatus, nextAccountId } from "./accountOrder";
import {
  accountUsage,
  meterKey,
  SESSION_WINDOW,
  scopedWindow,
  toneOf,
  WEEKLY_WINDOW,
} from "./accountUsage";
import { inFamilyOrder } from "./providerRow";

export interface ProviderPool {
  readonly meters: readonly AccountMeter[];
  readonly soonestReset: Date | null;
}

export interface ProviderSummary {
  readonly total: number;
  readonly ready: number;
  readonly limited: number;
  readonly needsReconnect: number;
  readonly pool: ProviderPool | null;
  readonly nextAccountId: string | null;
}

const POOL_FROM = 2;

const poolMeter = (window: MeterWindow, meters: readonly AccountMeter[]) =>
  Option.liftPredicate(
    Array.filter(meters, (meter) => meterKey(meter) === meterKey(window)),
    Array.isNonEmptyReadonlyArray,
  ).pipe(
    Option.map((windows): AccountMeter => {
      const total = Number.sumAll(Array.map(windows, (meter) => meter.percent));
      const percent = Math.round(total / windows.length);

      return { ...window, percent, resetsAt: null, tone: toneOf(percent, false) };
    }),
  );

const familyWindows = (meters: readonly AccountMeter[]) =>
  Array.map(inFamilyOrder(Array.filter(meters, (meter) => meter.kind === "scoped")), scopedWindow);

const soonest = (limited: readonly AccountUsage[]) =>
  Array.match(
    Array.filterMap(limited, (usage) => Option.fromNullable(usage.limitedUntil)),
    {
      onEmpty: () => null,
      onNonEmpty: (dates) => Array.min(dates, Order.Date),
    },
  );

interface ProviderPoolOptions {
  readonly ready: readonly AccountUsage[];
  readonly limited: readonly AccountUsage[];
}

const providerPool = ({ ready, limited }: ProviderPoolOptions) => {
  const meters = Array.flatMap(ready, (usage) => usage.meters);
  const pool: ProviderPool = {
    meters: Array.filterMap(
      Array.appendAll([SESSION_WINDOW, WEEKLY_WINDOW], familyWindows(meters)),
      (window) => poolMeter(window, meters),
    ),
    soonestReset: soonest(limited),
  };

  return pool.meters.length > 0 || pool.soonestReset !== null ? pool : null;
};

export const summarizeProvider = (rows: readonly ProviderRow[], now: Date) => {
  const usages = Array.map(rows, (row) => accountUsage(row, now));
  const ready = Array.filter(usages, (usage) => isReadyStatus(usage.status));
  const limited = Array.filter(usages, (usage) => usage.status === "limited");
  const reconnecting = Array.filter(usages, (usage) => usage.status === "needsReconnect");
  const pooled = rows.length >= POOL_FROM;

  return {
    total: rows.length,
    ready: ready.length,
    limited: limited.length,
    needsReconnect: reconnecting.length,
    pool: pooled ? providerPool({ ready, limited }) : null,
    nextAccountId: pooled ? nextAccountId(rows, now) : null,
  };
};
