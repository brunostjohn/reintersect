import type { CallSummaryInput, CallSummaryLiveItem } from "@reintersect/calls";
import type {
  CallSummarySource,
  CallSummarySourceLiveItem,
  CallSummarySourceParticipant,
} from "./types";
import { summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { Array, Option, pipe } from "effect";
import { companyEmailDomain } from "./emailDomain";

type HandledParticipant = CallSummarySourceParticipant & { readonly kind: "member" | "guest" };

const isHandledKind = (
  participant: CallSummarySourceParticipant,
): participant is HandledParticipant => participant.kind !== "agent";

const guestEmailDomain = (participant: HandledParticipant) =>
  pipe(
    Option.fromNullable(participant.email),
    Option.filter(() => participant.kind === "guest"),
    Option.flatMap(companyEmailDomain),
    Option.getOrNull,
  );

export const callSummarySourceHandles = ({
  participants,
  segments,
}: Pick<CallSummarySource, "participants" | "segments">) =>
  summaryHandlesByParticipant({
    participants: Array.map(participants, (participant) => ({
      id: participant.id,
      kind: participant.kind,
      memberId: participant.memberId,
      personId: participant.personId ?? null,
      personMemberId: participant.personMemberId ?? null,
      firstJoinedAt: participant.joinedAtMs === null ? null : new Date(participant.joinedAtMs),
      createdAt: new Date(participant.createdAtMs),
    })),
    speakerIds: new Set(Array.map(segments, (segment) => segment.participantId)),
  });

export const buildCallSummaryInput = (source: CallSummarySource): CallSummaryInput => {
  const participantNames = new Map(
    Array.map(source.participants, (participant) => [participant.id, participant.name] as const),
  );
  const participantsById = new Map(
    Array.map(source.participants, (participant) => [participant.id, participant] as const),
  );
  const handles = callSummarySourceHandles(source);
  const [heard, struck] = Array.partition(source.liveItems, (item) => item.struck);
  const toSummaryLiveItem = (item: CallSummarySourceLiveItem): CallSummaryLiveItem => ({
    kind: item.kind,
    seq: item.seq,
    ownerHandle: pipe(
      Option.fromNullable(item.ownerParticipantId),
      Option.flatMap((participantId) => Option.fromNullable(handles.get(participantId))),
      Option.getOrNull,
    ),
    ownerSetOnCall: item.ownerSetOnCall,
    addresseeName: item.addresseeName,
    text: item.text,
  });

  return {
    workspaceName: source.workspaceName,
    callTitle: source.callTitle,
    callDate: source.callDate,
    workspaceEmailDomain: source.workspaceEmailDomain,
    chat: Array.map(source.chat, (message) => ({
      name: participantNames.get(message.participantId) ?? "Unknown participant",
      atMs: Math.max(0, message.atMs - source.timelineOriginMs),
      text: message.text,
    })),
    participants: pipe(
      Array.fromIterable(handles),
      Array.dedupeWith(([, left], [, right]) => left === right),
      Array.filterMap(([participantId, handle]) =>
        pipe(
          Option.fromNullable(participantsById.get(participantId)),
          Option.filter(isHandledKind),
          Option.map((participant) => ({
            handle,
            name: participant.name,
            kind: participant.kind,
            startedTheCall:
              participant.kind === "member" && participant.memberId === source.creatorMemberId,
            emailDomain: guestEmailDomain(participant),
          })),
        ),
      ),
    ),
    segments: source.segments,
    liveItems: Array.map(heard, toSummaryLiveItem),
    struckLiveItems: Array.map(struck, (item) =>
      toSummaryLiveItem({ ...item, ownerSetOnCall: false }),
    ),
    participantNames,
    durationSeconds: source.durationSeconds,
  };
};
