import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { TagAttrs, VisualReplyAudience } from "./types.ts";
import { groupTranscriptSegments, voiceDisplayNumbers } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { agentDisplayNameForParticipant } from "@reintersect/effect/calls";
import {
  CALL_QUOTE_MAX_SEGMENT_SPAN,
  makeCallQuoteNode,
  plainTextFromContent,
  QuoteCallSourceSchema,
  quoteContentBlocks,
  quoteNode,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Option, pipe, Schema, String } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { audienceCallWhere, audienceCircleWhere } from "./access.ts";
import { tagAttr } from "./tags.ts";

const SEGMENT = /^s?(\d+)$/i;

const SEGMENT_RANGE = /^s?(\d+)\s*-\s*s?(\d+)$/i;

const PARTICIPANT_NAME_SELECT = {
  id: true,
  kind: true,
  guestName: true,
  deviceParticipantId: true,
  voiceIndex: true,
  voiceResolution: true,
  person: { select: { name: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} as const;

export interface ResolveQuoteOptions {
  readonly attrs: TagAttrs;
  readonly audience: VisualReplyAudience;
}

interface SegmentRange {
  readonly fromSeq: number;
  readonly toSeq: number;
}

const singleSegment = (raw: string) =>
  Option.map(Option.fromNullable(SEGMENT.exec(raw)), ([, seq]) => ({
    fromSeq: Number(seq),
    toSeq: Number(seq),
  }));

const segmentRange = (raw: string) =>
  Option.orElse(
    Option.map(Option.fromNullable(SEGMENT_RANGE.exec(raw)), ([, from, to]) => ({
      fromSeq: Number(from),
      toSeq: Number(to),
    })),
    () => singleSegment(raw),
  );

export const quotedSegmentsOf = (attrs: TagAttrs) =>
  pipe(
    Option.flatMap(tagAttr(attrs, "segment"), singleSegment),
    Option.orElse(() => Option.flatMap(tagAttr(attrs, "segments"), segmentRange)),
    Option.filter(
      ({ fromSeq, toSeq }) => toSeq >= fromSeq && toSeq - fromSeq <= CALL_QUOTE_MAX_SEGMENT_SPAN,
    ),
  );

interface CallQuoteOptions {
  readonly callId: string;
  readonly range: SegmentRange;
  readonly audience: VisualReplyAudience;
  readonly circleWhere: Prisma.TeamWhereInput;
}

const callQuote = Effect.fn("circleAgent.visualReply.callQuote")(function* ({
  callId,
  range,
  audience,
  circleWhere,
}: CallQuoteOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findFirst({
    where: {
      id: callId,
      organizationId: audience.reader.orgId,
      ...audienceCallWhere(audience, circleWhere),
    },
    select: {
      id: true,
      postId: true,
      timelineOriginMs: true,
      transcriptVersion: true,
      summaryTranscriptVersion: true,
      participants: { select: PARTICIPANT_NAME_SELECT },
    },
  });

  if (call === null) return Option.none<JSONContent>();

  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const speakerNames = new Map(
    Array.map(call.participants, (participant) => [
      participant.id,
      agentDisplayNameForParticipant({
        ...participant,
        voiceNumber: voiceNumbers.get(participant.id) ?? null,
      }),
    ]),
  );

  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: call.id,
      transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
      seq: { gte: range.fromSeq, lte: range.toSeq },
    },
    orderBy: { seq: "asc" },
    select: {
      seq: true,
      participantId: true,
      startMs: true,
      endMs: true,
      text: true,
    },
  });
  const turns = Array.map(groupTranscriptSegments(segments), (turn) =>
    Option.all({
      name: pipe(
        Array.head(turn.segments),
        Option.flatMap(({ participantId }) => Option.fromNullable(speakerNames.get(participantId))),
        Option.filter((name) => String.isNonEmpty(String.trim(name))),
      ),
      text: Option.liftPredicate(
        String.trim(
          Array.join(
            Array.map(turn.segments, ({ text }) => text),
            " ",
          ),
        ),
        String.isNonEmpty,
      ),
    }),
  );

  return pipe(
    Array.head(segments),
    Option.filter(() => segments.length === range.toSeq - range.fromSeq + 1),
    Option.flatMap((first) =>
      Option.all({
        source: Schema.decodeUnknownOption(QuoteCallSourceSchema)({
          kind: "call",
          id: call.id,
          postId: call.postId,
          fromSeq: range.fromSeq,
          toSeq: range.toSeq,
          startMs: first.startMs,
          spokenAt: Option.match(Option.fromNullable(call.timelineOriginMs), {
            onNone: () => null,
            onSome: (origin) => Number(origin) + first.startMs,
          }),
        }),
        turns: Option.flatMap(Option.all(turns), (spoken) =>
          Option.liftPredicate(spoken, Array.isNonEmptyArray),
        ),
      }),
    ),
    Option.map(({ source, turns: spoken }) => makeCallQuoteNode({ source, turns: spoken })),
  );
});

interface ConversationQuoteOptions {
  readonly kind: "post" | "reply";
  readonly id: string;
  readonly content: unknown;
}

const conversationQuote = ({ kind, id, content }: ConversationQuoteOptions) =>
  pipe(
    Schema.decodeUnknownOption(JsonContentSchema)(content),
    Option.flatMap((document) =>
      Option.all({
        exact: Option.liftPredicate(
          plainTextFromContent(document).slice(0, TEXT_ANCHOR_EXACT_MAX_LENGTH),
          String.isNonEmpty,
        ),
        blocks: Option.liftPredicate(
          quoteContentBlocks(document.content ?? []),
          Array.isNonEmptyReadonlyArray,
        ),
      }),
    ),
    Option.map(({ exact, blocks }) =>
      quoteNode({
        source: { kind, id },
        anchor: { exact, prefix: "", suffix: "", start: 0 },
        content: blocks,
      }),
    ),
  );

const messageQuote = Effect.fn("circleAgent.visualReply.messageQuote")(function* (
  messageId: string,
  circleWhere: Prisma.TeamWhereInput,
) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      ...PUBLISHED_COMMENT,
      id: messageId,
      internal: false,
      OR: [{ post: { team: circleWhere } }, { team: circleWhere }],
    },
    select: { id: true, content: true },
  });

  if (reply !== null) {
    return conversationQuote({ kind: "reply", id: reply.id, content: reply.content });
  }

  const post = yield* db.teamMessageBoardPost.findFirst({
    where: { id: messageId, team: circleWhere },
    select: { id: true, content: true },
  });

  return Option.flatMap(Option.fromNullable(post), ({ id, content }) =>
    conversationQuote({ kind: "post", id, content }),
  );
});

export const resolveQuote = Effect.fn("circleAgent.visualReply.quote")(function* ({
  attrs,
  audience,
}: ResolveQuoteOptions) {
  const circleWhere = yield* audienceCircleWhere(audience);
  const call = Option.all({ callId: tagAttr(attrs, "call"), range: quotedSegmentsOf(attrs) });

  const quoted = Option.match(call, {
    onSome: ({ callId, range }) => callQuote({ callId, range, audience, circleWhere }),
    onNone: () =>
      Option.match(tagAttr(attrs, "message"), {
        onNone: () => Effect.succeedNone,
        onSome: (messageId) => messageQuote(messageId, circleWhere),
      }),
  });

  return yield* Effect.catchTag(quoted, "PrismaConnectionError", () => Effect.succeedNone);
});
