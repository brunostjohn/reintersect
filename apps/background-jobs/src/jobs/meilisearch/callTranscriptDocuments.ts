import type { Prisma } from "@reintersect/database";
import type { CallParticipant, CallParticipantKind } from "@reintersect/database/generatedClient";
import type { CallParticipantDisplaySource } from "@reintersect/effect/calls";
import type { CallsIndexDocument } from "@reintersect/effect/types";
import { groupTranscriptSegments, voiceDisplayNumbers } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { callChatDocumentId, callTurnDocumentId } from "@reintersect/effect/services";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Effect, Option, pipe } from "effect";
import { callConversationTitle } from "#calls/display";
import { safeMessageText } from "./agentMessageText";
import { chunkCallText } from "./callTextChunks";

export const INDEXABLE_CALL_WHERE = {
  status: "ended",
  processingStatus: { in: ["ready", "skipped"] },
  recapDeletedAt: null,
} satisfies Prisma.CallWhereInput;

const PERSON_NAME_SELECT = {
  select: { user: { select: { firstName: true, lastName: true, name: true } } },
} as const;

export const CALL_TRANSCRIPT_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  createdById: true,
  createdBy: { select: { userId: true } },
  status: true,
  processingStatus: true,
  title: true,
  transcriptVersion: true,
  summaryTranscriptVersion: true,
  summary: true,
  timelineOriginMs: true,
  startedAt: true,
  summaryAt: true,
  createdAt: true,
  updatedAt: true,
  team: { select: { slug: true } },
  post: { select: { id: true, title: true, aiGeneratedTitle: true } },
  participants: {
    select: {
      id: true,
      kind: true,
      memberId: true,
      personId: true,
      deviceParticipantId: true,
      voiceIndex: true,
      voiceResolution: true,
      guestName: true,
      firstJoinedAt: true,
      createdAt: true,
      member: PERSON_NAME_SELECT,
      actor: { select: { externalWorkspaceName: true } },
      person: { select: { name: true, memberId: true } },
    },
  },
  chatMessages: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, participantId: true, body: true, createdAt: true },
  },
} as const satisfies Prisma.CallSelect;

export const CALL_SEGMENT_SELECT = {
  id: true,
  seq: true,
  participantId: true,
  startMs: true,
  endMs: true,
  text: true,
} as const satisfies Prisma.CallTranscriptSegmentSelect;

type CallTranscriptPayload = Prisma.CallGetPayload<{ select: typeof CALL_TRANSCRIPT_SELECT }>;

export interface CallTranscriptRow
  extends Omit<CallTranscriptPayload, "teamId" | "postId" | "team" | "post"> {
  readonly teamId: string;
  readonly postId: string;
  readonly team: NonNullable<CallTranscriptPayload["team"]>;
  readonly post: NonNullable<CallTranscriptPayload["post"]>;
}

export const circleCallTranscriptRow = ({
  teamId,
  postId,
  team,
  post,
  ...row
}: CallTranscriptPayload) =>
  Option.map(
    Option.all({
      teamId: Option.fromNullable(teamId),
      postId: Option.fromNullable(postId),
      team: Option.fromNullable(team),
      post: Option.fromNullable(post),
    }),
    (scope): CallTranscriptRow => ({ ...row, ...scope }),
  );

export type CallSegmentRow = Prisma.CallTranscriptSegmentGetPayload<{
  select: typeof CALL_SEGMENT_SELECT;
}>;

interface CallMessageAuthor {
  readonly id: string;
  readonly kind: CallParticipantKind;
  readonly memberId: string | null;
}

export interface CallTimeline {
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly timelineOriginMs: bigint | null;
}

export interface CallMessage {
  readonly at: Date;
  readonly documentId: string;
  readonly participantId: string;
  readonly text: string;
}

export interface CallTurnMessage extends CallMessage {
  readonly firstSeq: number;
}

export const callTimelineOriginMs = ({ createdAt, startedAt, timelineOriginMs }: CallTimeline) =>
  pipe(
    Option.fromNullable(timelineOriginMs),
    Option.map(Number),
    Option.getOrElse(() => (startedAt ?? createdAt).getTime()),
  );

export interface CallTurnMessagesOptions {
  readonly call: CallTimeline & { readonly id: string };
  readonly segments: ReadonlyArray<CallSegmentRow>;
}

interface CallTurnChunk extends CallTurnMessage {
  readonly startMs: number;
}

const callTurnChunkMessages = ({ call, segments }: CallTurnMessagesOptions) => {
  const originMs = callTimelineOriginMs(call);

  return Array.flatMap(groupTranscriptSegments(segments), (turn) =>
    Array.map(
      chunkCallText(
        Array.map(turn.segments, ({ seq, startMs, text }) => ({
          key: seq,
          startMs,
          text: safeMessageText(text),
        })),
      ),
      (chunk): CallTurnChunk => ({
        at: new Date(originMs + chunk.startMs),
        documentId: callTurnDocumentId({ callId: call.id, firstSeq: chunk.key, part: chunk.part }),
        firstSeq: chunk.key,
        participantId: turn.participantId,
        startMs: chunk.startMs,
        text: chunk.text,
      }),
    ),
  );
};

export interface CallChatText {
  readonly createdAt: Date;
  readonly id: string;
  readonly participantId: string;
  readonly text: string;
}

export const callChatChunkMessages = (message: CallChatText) =>
  Array.map(
    chunkCallText([{ key: 0, startMs: 0, text: message.text }]),
    (chunk): CallMessage => ({
      at: message.createdAt,
      documentId: callChatDocumentId(message.id, chunk.part),
      participantId: message.participantId,
      text: chunk.text,
    }),
  );

export interface CallDocumentCall {
  readonly id: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly team: { readonly slug: string };
  readonly teamId: string;
}

export const callDocumentBase = (call: CallDocumentCall, title: string) => ({
  orgId: call.organizationId,
  circleIds: [call.teamId],
  callId: call.id,
  postId: call.postId,
  teamSlug: call.team.slug,
  title,
});

type CallDocumentSpeaker = CallMessageAuthor &
  CallParticipantDisplaySource &
  Pick<CallParticipant, "deviceParticipantId" | "voiceIndex" | "voiceResolution">;

interface CallSpeakerDocumentCall extends CallDocumentCall {
  readonly participants: ReadonlyArray<CallDocumentSpeaker>;
}

const speakerOf = (call: CallSpeakerDocumentCall, participantId: string) => {
  const author = pipe(
    Array.findFirst(call.participants, ({ id }) => id === participantId),
    Option.filter(({ kind }) => kind !== "agent"),
  );
  const voiceNumber = voiceDisplayNumbers(call.participants).get(participantId) ?? null;

  return {
    speakerName: pipe(
      author,
      Option.map((speaker) => displayNameForParticipant({ ...speaker, voiceNumber })),
      Option.getOrNull,
    ),
    speakerProbable: Option.exists(
      author,
      ({ kind, voiceResolution }) => kind === "voice" && isProbableResolution(voiceResolution),
    ),
    speakerMemberId: pipe(
      author,
      Option.filter(({ kind }) => kind === "member" || kind === "voice"),
      Option.flatMapNullable(({ memberId }) => memberId),
      Option.getOrNull,
    ),
  };
};

interface CallDocumentsSource {
  readonly call: CallSpeakerDocumentCall & CallTimeline;
  readonly segments: ReadonlyArray<CallSegmentRow>;
  readonly title: string;
}

export const buildCallTurnDocuments = ({ call, segments, title }: CallDocumentsSource) =>
  Array.map(
    callTurnChunkMessages({ call, segments }),
    (message): CallsIndexDocument => ({
      id: message.documentId,
      ...callDocumentBase(call, title),
      kind: "turn",
      text: message.text,
      createdAt: message.at.getTime(),
      ...speakerOf(call, message.participantId),
      summaryKind: null,
      segmentSeq: message.firstSeq,
      startMs: message.startMs,
      messageId: null,
    }),
  );

interface CallChatDocumentsOptions {
  readonly call: CallSpeakerDocumentCall;
  readonly chat: ReadonlyArray<CallChatText>;
  readonly title: string;
}

export const buildCallChatDocuments = ({ call, chat, title }: CallChatDocumentsOptions) =>
  Array.flatMap(chat, (chatMessage) =>
    Array.map(
      callChatChunkMessages(chatMessage),
      (message): CallsIndexDocument => ({
        id: message.documentId,
        ...callDocumentBase(call, title),
        kind: "chat",
        text: message.text,
        createdAt: message.at.getTime(),
        ...speakerOf(call, message.participantId),
        summaryKind: null,
        segmentSeq: null,
        startMs: null,
        messageId: chatMessage.id,
      }),
    ),
  );

export interface CallTitleSource {
  readonly post: CallTranscriptRow["post"];
  readonly title: string | null;
}

export const callDocumentTitle = Effect.fn("meilisearch.callDocumentTitle")(function* (
  call: CallTitleSource,
) {
  const own = call.title?.trim() ?? "";

  if (own.length > 0) return own;

  return yield* callConversationTitle(call.post);
});

export interface SummarisedCall {
  readonly id: string;
  readonly summaryTranscriptVersion: number | null;
}

export interface SummarisedTranscript {
  readonly segments: ReadonlyArray<CallSegmentRow>;
  readonly transcriptVersion: number;
}

export const loadSummarisedTranscript = Effect.fn("meilisearch.loadSummarisedTranscript")(
  function* ({ id, summaryTranscriptVersion }: SummarisedCall) {
    const db = yield* PrismaService;

    if (summaryTranscriptVersion === null) return Option.none<SummarisedTranscript>();

    const segments = yield* db.callTranscriptSegment.findMany({
      orderBy: [{ startMs: "asc" }, { seq: "asc" }],
      select: CALL_SEGMENT_SELECT,
      where: { callId: id, transcriptVersion: summaryTranscriptVersion },
    });

    return Option.some<SummarisedTranscript>({
      segments,
      transcriptVersion: summaryTranscriptVersion,
    });
  },
);
