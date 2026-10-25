import type { CallSummary, SummarySegmentSpeaker } from "@reintersect/calls";
import type { RecapMemberCall, RecapStatus } from "@reintersect/recap-svelte";
import type { CallRecord, CallRecordParticipant } from "$lib/components/calls/callRecord";
import { CallSummarySchema, summaryProbableRefs, voiceDisplayNumbers } from "@reintersect/calls";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Option, pipe, Schema } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { participantName } from "$lib/components/calls/block/callPeople";
import { participantHandles, summaryHandles } from "$lib/components/calls/callCardState";
import { callSubtitle, callTitle } from "$lib/components/calls/callRecord";
import { wrapApollo } from "$lib/utils";

const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

export const recapStatus = ({
  status,
  processingStatus,
  recapDeletedAt,
}: Pick<CallRecord, "status" | "processingStatus" | "recapDeletedAt">): RecapStatus => {
  if (status !== "ended") return "open";
  if (recapDeletedAt !== null) return "deleted";
  if (processingStatus === "pending") return "transcribing";

  return processingStatus;
};

const recapPersonKind = ({ kind, memberId }: Pick<CallRecordParticipant, "kind" | "memberId">) => {
  if (kind === "external") return "guest";
  if (kind === "voice") return memberId === null ? "guest" : "member";

  return kind;
};

const recapPersonName = (
  participant: CallRecordParticipant,
  voiceNumbers: ReadonlyMap<string, number>,
) =>
  pipe(
    Option.fromNullable(participant.person),
    Option.filter(() => participant.kind === "guest" && participant.voiceLabeledAt !== null),
    Option.match({
      onNone: () => participantName(participant, voiceNumbers),
      onSome: (person) => userDisplayName(person.member?.user, person.name),
    }),
  );

interface MemberRecapCallOptions {
  call: CallRecord;
  conversationTitle: string;
  circle: RecapMemberCall["circle"];
  memberId: string | undefined;
  deletedBy: string | null;
}

export const memberRecapCall = ({
  call,
  conversationTitle,
  circle,
  memberId,
  deletedBy,
}: MemberRecapCallOptions): RecapMemberCall => {
  const summary = Option.getOrNull(decodeSummary(call.summary));
  const handles = new Map(
    Array.map(
      [...summaryHandles(call.participants, summary?.handles)],
      ([handle, id]) => [id, handle] as const,
    ),
  );
  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const people = Array.map(call.participants, (participant) => {
    const user = participant.member?.user ?? participant.person?.member?.user;
    const image = wrapApollo(user?.image ?? participant.actor?.avatarUrl) ?? null;

    return {
      id: participant.id,
      name: recapPersonName(participant, voiceNumbers),
      kind: recapPersonKind(participant),
      memberId: participant.memberId,
      image,
      imageSrcset: buildAvatarSrcset({ image, imageTransformedAt: user?.imageTransformedAt }),
      joined: participant.firstJoinedAt !== null,
      handle: handles.get(participant.id) ?? null,
    };
  });

  return {
    title: callTitle(call, conversationTitle),
    subtitle: callSubtitle(call, conversationTitle) ?? null,
    circle,
    startedAt: call.startedAt,
    durationSeconds: call.durationSeconds,
    status: recapStatus(call),
    degraded: call.degraded && call.recapDeletedAt === null,
    degradedGapMinutes: call.degradedGapMinutes,
    summary,
    people,
    viewerParticipantIds: Array.filterMap(people, (person) =>
      memberId !== undefined && person.memberId === memberId
        ? Option.some(person.id)
        : Option.none(),
    ),
    deletedBy,
  };
};

interface RecapProbableRefsOptions {
  readonly participants: CallRecord["participants"];
  readonly summary: CallSummary | null;
  readonly segments: readonly SummarySegmentSpeaker[];
}

export const recapProbableRefs = ({ participants, summary, segments }: RecapProbableRefsOptions) =>
  summary === null
    ? []
    : summaryProbableRefs({
        summary,
        handles: participantHandles(participants, summary.handles),
        participants,
        segments,
      });
