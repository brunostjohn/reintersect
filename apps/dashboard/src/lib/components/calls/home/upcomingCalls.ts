import type { UpcomingCall } from "./types";
import { Array, Duration, Order } from "effect";

const HOUR_MS = Duration.toMillis(Duration.hours(1));

export const UPCOMING_HORIZON_MS = Duration.toMillis(Duration.days(7));

export const upcomingWindow = (nowMs: number) => {
  const start = Math.floor(nowMs / HOUR_MS) * HOUR_MS - HOUR_MS;

  return { nowMs: start, untilMs: start + UPCOMING_HORIZON_MS + 2 * HOUR_MS };
};

const BY_STARTED = Order.mapInput(Order.number, (call: UpcomingCall) => call.startedAt ?? 0);

const BY_SCHEDULED = Order.mapInput(Order.number, (call: UpcomingCall) => call.scheduledFor ?? 0);

export const orderUpcomingCalls = (calls: readonly UpcomingCall[], nowMs: number) => [
  ...Array.sort(
    Array.filter(calls, ({ status }) => status === "live"),
    BY_STARTED,
  ),
  ...Array.sort(
    Array.filter(
      calls,
      ({ status, scheduledFor }) =>
        status === "scheduled" &&
        scheduledFor !== null &&
        scheduledFor <= nowMs + UPCOMING_HORIZON_MS,
    ),
    BY_SCHEDULED,
  ),
];
