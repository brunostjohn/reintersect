import type { UpcomingCall, UpcomingEntry, UpcomingMirror } from "./types";
import { Array, Duration, Order } from "effect";

const HOUR_MS = Duration.toMillis(Duration.hours(1));

export const UPCOMING_HORIZON_MS = Duration.toMillis(Duration.days(7));

export const upcomingWindow = (nowMs: number) => {
  const start = Math.floor(nowMs / HOUR_MS) * HOUR_MS - HOUR_MS;

  return { nowMs: start, untilMs: start + UPCOMING_HORIZON_MS + 2 * HOUR_MS };
};

const BY_STARTED = Order.mapInput(Order.number, ({ call }: UpcomingEntry) => call.startedAt ?? 0);

const BY_SCHEDULED = Order.mapInput(
  Order.number,
  ({ call }: UpcomingEntry) => call.scheduledFor ?? 0,
);

export interface OrderUpcomingOptions {
  readonly calls: readonly UpcomingCall[];
  readonly mirrors: readonly UpcomingMirror[];
  readonly nowMs: number;
}

export const orderUpcoming = ({ calls, mirrors, nowMs }: OrderUpcomingOptions) => {
  const entries = [
    ...Array.map(calls, (call): UpcomingEntry => ({ kind: "call", call })),
    ...Array.map(mirrors, (call): UpcomingEntry => ({ kind: "mirror", call })),
  ];

  return [
    ...Array.sort(
      Array.filter(entries, ({ call }) => call.status === "live"),
      BY_STARTED,
    ),
    ...Array.sort(
      Array.filter(
        entries,
        ({ call: { status, scheduledFor } }) =>
          status === "scheduled" &&
          scheduledFor !== null &&
          scheduledFor <= nowMs + UPCOMING_HORIZON_MS,
      ),
      BY_SCHEDULED,
    ),
  ];
};
