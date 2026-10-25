import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { WithMemberId, WithOrgId } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccessToTeam, paginate, WithPagination } from "#helpers/index";
import { inDmCallPair } from "#queries/calls";

export const CALL_RECAP_CITED_SEGMENTS_MAX = 200;

export const CALL_RECAP_VOICES_MAX = 16;

export const CALL_RECAP_VOICE_SEGMENTS_MAX = 400;

interface RecapCallOptions {
  readonly callId: string;
  readonly teamId: string | null;
}

type RecapCtx = WithMemberId & WithOrgId;

interface RecapTranscriptOptions extends RecapCallOptions {
  readonly transcriptVersion: number;
}

const TRANSCRIPT_ORDER = ["startMs", "seq"] as const;

const RECAP_CALL_FIELDS = { callId: Schema.String, teamId: Schema.NullOr(Schema.String) };

const RECAP_TRANSCRIPT_FIELDS = { ...RECAP_CALL_FIELDS, transcriptVersion: Schema.Number };

const endedVisibleCall =
  (ctx: RecapCtx, { callId, teamId }: RecapCallOptions) =>
  <TReturn, TPinned extends string = never>(q: Query<"call", LiveSchema, TReturn, TPinned>) => {
    const ended = q.where("id", "=", callId).where("status", "=", "ended");

    return teamId === null
      ? inDmCallPair(ctx)(ended)
      : ended.whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true });
  };

const recapTranscript = (ctx: RecapCtx, options: RecapTranscriptOptions) =>
  builder.callTranscriptSegment
    .where("callId", "=", options.callId)
    .where("transcriptVersion", "=", options.transcriptVersion)
    .whereExists("call", endedVisibleCall(ctx, options));

const recapChat = (ctx: RecapCtx, options: RecapCallOptions) =>
  builder.callChatMessage
    .where("callId", "=", options.callId)
    .whereExists("call", endedVisibleCall(ctx, options))
    .related("reactions", (reactions) => reactions.orderBy("createdAt", "asc"));

export const callRecapQueries = {
  transcriptSegments: defineQuery(
    Schema.Struct({
      ...RECAP_TRANSCRIPT_FIELDS,
      inclusive: Schema.optional(Schema.Boolean),
    }).pipe(WithPagination()),
    ({ args: { callId, teamId, transcriptVersion, dir, limit, start, inclusive }, ctx }) =>
      paginate(recapTranscript(ctx, { callId, teamId, transcriptVersion }), {
        dir,
        limit,
        start,
        inclusive,
        orderBy: TRANSCRIPT_ORDER,
      }),
  ),
  transcriptSegment: defineQuery(
    Schema.Struct({ ...RECAP_TRANSCRIPT_FIELDS, seq: Schema.Number }),
    ({ args: { callId, teamId, transcriptVersion, seq }, ctx }) =>
      recapTranscript(ctx, { callId, teamId, transcriptVersion }).where("seq", "=", seq).one(),
  ),
  citedSegments: defineQuery(
    Schema.Struct({
      ...RECAP_TRANSCRIPT_FIELDS,
      seqs: Schema.Array(Schema.Number).pipe(Schema.maxItems(CALL_RECAP_CITED_SEGMENTS_MAX)),
    }),
    ({ args: { callId, teamId, transcriptVersion, seqs }, ctx }) =>
      recapTranscript(ctx, { callId, teamId, transcriptVersion })
        .where("seq", "IN", [...seqs])
        .orderBy("seq", "asc"),
  ),
  voiceSegments: defineQuery(
    Schema.Struct({
      ...RECAP_TRANSCRIPT_FIELDS,
      participantIds: Schema.Array(Schema.String).pipe(Schema.maxItems(CALL_RECAP_VOICES_MAX)),
    }),
    ({ args: { callId, teamId, transcriptVersion, participantIds }, ctx }) =>
      recapTranscript(ctx, { callId, teamId, transcriptVersion })
        .where("participantId", "IN", [...participantIds])
        .orderBy("seq", "asc")
        .limit(CALL_RECAP_VOICE_SEGMENTS_MAX),
  ),
  chatMessages: defineQuery(
    Schema.Struct({ ...RECAP_CALL_FIELDS, inclusive: Schema.optional(Schema.Boolean) }).pipe(
      WithPagination(),
    ),
    ({ args: { callId, teamId, dir, limit, start, inclusive }, ctx }) =>
      paginate(recapChat(ctx, { callId, teamId }), { dir, limit, start, inclusive }),
  ),
  chatMessage: defineQuery(
    Schema.Struct({ ...RECAP_CALL_FIELDS, messageId: Schema.String }),
    ({ args: { callId, teamId, messageId }, ctx }) =>
      recapChat(ctx, { callId, teamId }).where("id", "=", messageId).one(),
  ),
};

export type CallRecapSegmentRow = NonNullable<
  QueryResultType<typeof callRecapQueries.transcriptSegment>
>;

export type CallRecapChatMessageRow = NonNullable<
  QueryResultType<typeof callRecapQueries.chatMessage>
>;

export type CallRecapVoiceSegmentsResult = QueryResultType<typeof callRecapQueries.voiceSegments>;
