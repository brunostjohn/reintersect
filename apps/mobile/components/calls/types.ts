import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { AvatarUser } from "@/components/AvatarWrapper";

export type CallRecord = QueryResultType<typeof queries.calls.forPost>[number];

export type CallRecordParticipant = CallRecord["participants"][number];

export type CallRecordInvite = CallRecord["invites"][number];

export type CallRsvpResponse = NonNullable<CallRecordParticipant["rsvp"]>;

export type CallDetail = NonNullable<QueryResultType<typeof queries.calls.byId>>;

export type CallReference = NonNullable<QueryResultType<typeof queries.calls.reference>>;

export type CallTeamRecord = QueryResultType<typeof queries.calls.forTeam>[number];

export type CallCardState =
  | "live"
  | "live_empty"
  | "scheduled"
  | "scheduled_joinable"
  | "ended_working"
  | "ended_summary"
  | "ended_no_transcript"
  | "ended_failed"
  | "ended_recap_deleted"
  | "hidden";

export type VisibleCallCardState = Exclude<CallCardState, "hidden">;

export type CallNoun = "meeting" | "call";

export interface CallPerson {
  id: string;
  memberId: string | null;
  name: string;
  user?: AvatarUser | null;
  kind?: CallRecordParticipant["kind"];
  identity?: string;
}

export type CallRsvpGroupKey = CallRsvpResponse | "pending";

export interface CallRsvpGroup {
  key: CallRsvpGroupKey;
  label: string;
  people: readonly CallPerson[];
}

export type RecapPane = "summary" | "transcript" | "chat";

export type CallSummaryOpenSource =
  | "card"
  | "timeline"
  | "notification"
  | "citation"
  | "search"
  | "share";

export interface CallMenuActions {
  onViewTranscript?: () => void;
  onInvite?: () => void;
  onRename?: () => void;
  onMove?: () => void;
  onCopyLink?: () => void;
  onEnd?: () => void;
  onCancel?: () => void;
}
