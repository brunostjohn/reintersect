import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type UpcomingCallRow = QueryResultType<typeof queries.calls.upcomingForMember>[number];

export type UpcomingCall = UpcomingCallRow & { readonly postId: string };

export type UpcomingPairCall = UpcomingCallRow & {
  readonly dmMemberAId: string;
  readonly dmMemberBId: string;
};

export type UpcomingMirror = QueryResultType<typeof queries.calls.upcomingMirrorsForMember>[number];

interface UpcomingOwnEntry {
  readonly kind: "call";
  readonly call: UpcomingCall;
}

interface UpcomingMirrorEntry {
  readonly kind: "mirror";
  readonly call: UpcomingMirror;
}

interface UpcomingPairEntry {
  readonly kind: "pair";
  readonly call: UpcomingPairCall;
}

export type UpcomingEntry = UpcomingOwnEntry | UpcomingMirrorEntry | UpcomingPairEntry;
