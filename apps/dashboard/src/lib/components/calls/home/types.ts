import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type UpcomingCall = QueryResultType<typeof queries.calls.upcomingForMember>[number];

export type UpcomingMirror = QueryResultType<typeof queries.calls.upcomingMirrorsForMember>[number];

interface UpcomingOwnEntry {
  readonly kind: "call";
  readonly call: UpcomingCall;
}

interface UpcomingMirrorEntry {
  readonly kind: "mirror";
  readonly call: UpcomingMirror;
}

export type UpcomingEntry = UpcomingOwnEntry | UpcomingMirrorEntry;
