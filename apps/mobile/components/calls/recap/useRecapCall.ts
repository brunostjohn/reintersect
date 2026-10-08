import type { JSONContent } from "@tiptap/core";
import type { CallDetail, CallPerson } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { nobodyJoined, summaryHandles } from "@/components/calls/callCardState";
import { callDisplayTitle } from "@/components/calls/callFormat";
import { recapDeletedLabel, toCallPerson } from "@/components/calls/callPeople";
import { decodeCallSummary, summaryCitedSeqs } from "@/components/calls/callSummary";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useMyMemberId } from "@/lib/member";

export type RecapStatus =
  | "open"
  | "transcribing"
  | "summarizing"
  | "ready"
  | "failed"
  | "skipped"
  | "deleted";

const recapStatus = ({
  status,
  processingStatus,
  recapDeletedAt,
  participants,
}: Pick<
  CallDetail,
  "status" | "processingStatus" | "recapDeletedAt" | "participants"
>): RecapStatus => {
  if (status !== "ended") return "open";
  if (recapDeletedAt !== null) return "deleted";
  if (processingStatus === "ready" || processingStatus === "failed") return processingStatus;
  if (nobodyJoined(participants)) return "skipped";
  if (processingStatus === "pending") return "transcribing";

  return processingStatus;
};

const recapPeople = (participants: CallDetail["participants"]) => {
  const people = new Map<string, CallPerson>(
    Array.map(participants, (participant) => [participant.id, toCallPerson(participant)] as const),
  );
  const handles = new Map(
    Array.filterMap([...summaryHandles(participants)], ([handle, participantId]) =>
      Option.map(
        Option.fromNullable(people.get(participantId)),
        (person) => [handle, person] as const,
      ),
    ),
  );

  return { people, handles };
};

interface RecapDeletionOptions {
  call: CallDetail;
  status: RecapStatus;
  memberId: string;
  elevated: boolean;
}

const recapDeletion = ({ call, status, memberId, elevated }: RecapDeletionOptions) => ({
  deletedLabel: status === "deleted" ? recapDeletedLabel({ call, viewerMemberId: memberId }) : "",
  canDelete:
    status !== "deleted" && call.status === "ended" && (call.createdById === memberId || elevated),
});

const NO_DELETION = { deletedLabel: "", canDelete: false };

const recapTranscriptVersion = (call: CallDetail | undefined) =>
  call === undefined ? 0 : (call.summaryTranscriptVersion ?? call.transcriptVersion);

const recapSummary = (call: CallDetail | undefined, status: RecapStatus) =>
  call !== undefined && status === "ready" ? decodeCallSummary(call.summary) : null;

export const useRecapCall = (callId: string) => {
  const enabled = useCallsEnabled();
  const memberId = useMyMemberId();
  const [call, callDetails] = useQuery(enabled && queries.calls.byId({ callId }));
  const [reference] = useQuery(enabled && queries.calls.reference({ callId }));
  const teamSlug = reference?.team?.slug;
  const [membership] = useQuery(teamSlug !== undefined && queries.circles.meMember({ teamSlug }));
  const status = call ? recapStatus(call) : "open";
  const summary = recapSummary(call, status);
  const transcriptVersion = recapTranscriptVersion(call);
  const citeSeqs = summary === null ? [] : summaryCitedSeqs(summary);
  const [cited] = useQuery(
    call !== undefined &&
      citeSeqs.length > 0 &&
      queries.callRecap.citedSegments({
        callId,
        teamId: call.teamId,
        transcriptVersion,
        seqs: citeSeqs,
      }),
  );
  const conversationTitle =
    plainTextFromContent(reference?.post?.title as JSONContent | undefined).trim() ||
    m.common_labels_untitled_conversation();
  const title = callDisplayTitle(call?.title, conversationTitle);
  const elevated = membership?.role === "owner" || membership?.role === "admin";
  const team = reference?.team;

  return {
    enabled,
    call,
    missing: callDetails.type === "complete" && call === undefined,
    teamSlug,
    circle: team ? `${team.emoji} ${team.name}`.trim() : "",
    title,
    status,
    summary,
    transcriptVersion,
    citeTimes: new Map(Array.map(cited ?? [], ({ seq, startMs }) => [seq, startMs] as const)),
    ...recapPeople(call?.participants ?? []),
    ...(call ? recapDeletion({ call, status, memberId, elevated }) : NO_DELETION),
  };
};

export type RecapCall = ReturnType<typeof useRecapCall>;
