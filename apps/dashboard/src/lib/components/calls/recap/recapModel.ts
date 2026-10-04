import type { RecapMemberCall, RecapStatus } from "@reintersect/recap-svelte";
import type { CallRecord } from "$lib/components/calls/callRecord";
import { CallSummarySchema } from "@reintersect/calls";
import { Array, Option, Schema } from "effect";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { participantName } from "$lib/components/calls/block/callPeople";
import { summaryHandles } from "$lib/components/calls/callCardState";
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
  const handles = new Map(
    Array.map([...summaryHandles(call.participants)], ([handle, id]) => [id, handle] as const),
  );
  const people = Array.map(call.participants, (participant) => {
    const image =
      wrapApollo(participant.member?.user?.image ?? participant.actor?.avatarUrl) ?? null;

    return {
      id: participant.id,
      name: participantName(participant),
      kind: participant.kind === "external" ? ("guest" as const) : participant.kind,
      memberId: participant.memberId,
      image,
      imageSrcset: buildAvatarSrcset({
        image,
        imageTransformedAt: participant.member?.user?.imageTransformedAt,
      }),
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
    summary: Option.getOrNull(decodeSummary(call.summary)),
    people,
    viewerParticipantIds: Array.filterMap(people, (person) =>
      memberId !== undefined && person.memberId === memberId
        ? Option.some(person.id)
        : Option.none(),
    ),
    deletedBy,
  };
};
