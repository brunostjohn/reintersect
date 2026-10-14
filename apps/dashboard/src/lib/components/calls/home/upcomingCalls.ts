import type { UpcomingCallRow, UpcomingEntry, UpcomingMirror, UpcomingPairCall } from "./types";
import { Array, Duration, Option, Order } from "effect";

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

const circleEntry = (call: UpcomingCallRow) =>
  Option.map(
    Option.fromNullable(call.postId),
    (postId): UpcomingEntry => ({ kind: "call", call: { ...call, postId } }),
  );

const pairEntry = (call: UpcomingCallRow) =>
  Option.map(
    Option.all({
      dmMemberAId: Option.fromNullable(call.dmMemberAId),
      dmMemberBId: Option.fromNullable(call.dmMemberBId),
    }),
    (pair): UpcomingEntry => ({ kind: "pair", call: { ...call, ...pair } }),
  );

export const pairPartnerId = (
  { dmMemberAId, dmMemberBId }: Pick<UpcomingPairCall, "dmMemberAId" | "dmMemberBId">,
  viewerMemberId: string,
) => (dmMemberAId === viewerMemberId ? dmMemberBId : dmMemberAId);

export interface OrderUpcomingOptions {
  readonly calls: readonly UpcomingCallRow[];
  readonly mirrors: readonly UpcomingMirror[];
  readonly nowMs: number;
}

export const orderUpcoming = ({ calls, mirrors, nowMs }: OrderUpcomingOptions) => {
  const entries = [
    ...Array.filterMap(calls, (call) => Option.orElse(circleEntry(call), () => pairEntry(call))),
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
