import type { ExpressionBuilder, LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx } from "./types";
import { visibleComment } from "./comment";
import { visibleDirectMessage } from "./directMessage";
import { isActiveMemberByUserId } from "./member";
import { hasAccess } from "./team";

export const VOICE_MEMOS_PER_MESSAGE_MAX = 10;

export const VOICE_MEMO_TOPIC_EVENTS_MAX = 4;

const VOICE_MEMO_MAX_MS = 900_000;

const VOICE_MEMO_SEGMENT_PAUSE_MS = 2000;

export const VOICE_MEMO_PREVIEW_SEGMENTS_MAX = VOICE_MEMO_MAX_MS / VOICE_MEMO_SEGMENT_PAUSE_MS;

export const VOICE_MEMO_PROMISES_MAX = 20;

const isDirectMessageParticipant =
  (ctx: SessionCtx) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"memberChatMessage", LiveSchema>) =>
    or(
      and(
        cmp("fromMemberId", "=", ctx.memberId),
        exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
      ),
      and(
        cmp("toMemberId", "=", ctx.memberId),
        exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
      ),
    );

export const readableVoiceMemo =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"voiceMemo", LiveSchema, TReturn, TPinned>) =>
    q.where("organizationId", "=", ctx.orgId).where(({ exists, or }) =>
      or(
        exists("comment", (comment) =>
          visibleComment(ctx)(comment).whereExists("team", hasAccess(ctx)),
        ),
        exists("memberChatMessage", (message) =>
          visibleDirectMessage(ctx)(message).where(isDirectMessageParticipant(ctx)),
        ),
      ),
    );

export const withVoiceMemoPeople = <TReturn, TPinned extends string = never>(
  q: Query<"voiceMemo", LiveSchema, TReturn, TPinned>,
) =>
  q
    .related("speakers", (speaker) =>
      speaker
        .orderBy("index", "asc")
        .related("person", (person) =>
          person.related("member", (member) => member.related("user")),
        ),
    )
    .related("topicEvents", (event) =>
      event
        .where("kind", "=", "voiceMemoTopic")
        .orderBy("voiceMemoTopicIndex", "asc")
        .limit(VOICE_MEMO_TOPIC_EVENTS_MAX),
    )
    .related("promises", (promise) =>
      promise
        .where("status", "=", "open")
        .orderBy("createdAt", "asc")
        .limit(VOICE_MEMO_PROMISES_MAX)
        .related("person")
        .related("owedTo", (member) => member.related("user")),
    );

export const voiceMemoPreviews = <TReturn, TPinned extends string = never>(
  q: Query<"voiceMemo", LiveSchema, TReturn, TPinned>,
) =>
  withVoiceMemoPeople(q)
    .related("segments", (segment) =>
      segment.orderBy("seq", "asc").limit(VOICE_MEMO_PREVIEW_SEGMENTS_MAX),
    )
    .orderBy("createdAt", "asc")
    .limit(VOICE_MEMOS_PER_MESSAGE_MAX);
