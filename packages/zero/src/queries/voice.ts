import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  readableVoiceMemo,
  VOICE_MEMOS_PER_MESSAGE_MAX,
  withVoiceMemoPeople,
} from "#helpers/voiceMemo";
import { visibleCall } from "#queries/calls";

export const UNLABELED_VOICES_MAX = 16;

const withTranscript = <TReturn, TPinned extends string = never>(
  q: Query<"voiceMemo", LiveSchema, TReturn, TPinned>,
) => withVoiceMemoPeople(q).related("segments", (segment) => segment.orderBy("seq", "asc"));

export const voiceQueries = {
  memoForMessage: defineQuery(
    Schema.Struct({ commentId: Schema.String }),
    ({ args: { commentId }, ctx }) =>
      withTranscript(readableVoiceMemo(ctx)(builder.voiceMemo.where("commentId", "=", commentId)))
        .orderBy("createdAt", "asc")
        .limit(VOICE_MEMOS_PER_MESSAGE_MAX),
  ),
  memoForDirectMessage: defineQuery(
    Schema.Struct({ memberChatMessageId: Schema.String }),
    ({ args: { memberChatMessageId }, ctx }) =>
      withTranscript(
        readableVoiceMemo(ctx)(
          builder.voiceMemo.where("memberChatMessageId", "=", memberChatMessageId),
        ),
      )
        .orderBy("createdAt", "asc")
        .limit(VOICE_MEMOS_PER_MESSAGE_MAX),
  ),
  unlabeledForCall: defineQuery(
    Schema.Struct({ callId: Schema.String }),
    ({ args: { callId }, ctx }) =>
      builder.callParticipant
        .where("callId", "=", callId)
        .where("kind", "=", "voice")
        .where("voiceResolution", "IN", ["pending", "unknown"])
        .whereExists("call", visibleCall(ctx))
        .orderBy("voiceIndex", "asc")
        .limit(UNLABELED_VOICES_MAX)
        .related("person")
        .related("device", (device) =>
          device.related("member", (member) => member.related("user")),
        ),
  ),
};

export type VoiceMemoForMessageResult = QueryResultType<typeof voiceQueries.memoForMessage>;
export type VoiceMemoForDirectMessageResult = QueryResultType<
  typeof voiceQueries.memoForDirectMessage
>;
export type UnlabeledCallVoicesResult = QueryResultType<typeof voiceQueries.unlabeledForCall>;
