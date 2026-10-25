import type { ConversationEventSource, ConversationSourceRef } from "./types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const EVENT_CIRCLE_SELECT = {
  id: true,
  name: true,
  slug: true,
  orgId: true,
  visibility: true,
  external: true,
} as const;

const AUTHOR_SELECT = { ...ACTOR_IDENTITY_SELECT, appInstallId: true } as const;

const loadPostSource = Effect.fn("appEvents.loadPostSource")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: {
      id: true,
      title: true,
      content: true,
      createdAt: true,
      author: { select: AUTHOR_SELECT },
      team: { select: EVENT_CIRCLE_SELECT },
    },
  });

  return Option.map(
    Option.fromNullable(post),
    (row): ConversationEventSource => ({
      kind: "post",
      id: row.id,
      conversationId: row.id,
      conversationTitle: row.title,
      parentReplyId: null,
      chatMessage: false,
      content: row.content,
      createdAt: row.createdAt,
      circle: row.team,
      author: row.author,
    }),
  );
});

const loadReplySource = Effect.fn("appEvents.loadReplySource")(function* (replyId: string) {
  const db = yield* PrismaService;

  const reply = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: replyId, ...PUBLISHED_COMMENT },
    select: {
      id: true,
      content: true,
      createdAt: true,
      repliesToId: true,
      author: { select: AUTHOR_SELECT },
      team: { select: EVENT_CIRCLE_SELECT },
      streamEntry: { select: { id: true } },
      post: { select: { id: true, title: true, team: { select: EVENT_CIRCLE_SELECT } } },
    },
  });

  return Option.flatMap(Option.fromNullable(reply), (row) =>
    Option.map(
      Option.orElse(Option.fromNullable(row.post?.team), () => Option.fromNullable(row.team)),
      (circle): ConversationEventSource => ({
        kind: "reply",
        id: row.id,
        conversationId: row.post?.id ?? null,
        conversationTitle: row.post?.title ?? null,
        parentReplyId: row.repliesToId,
        chatMessage: row.streamEntry !== null,
        content: row.content,
        createdAt: row.createdAt,
        circle,
        author: row.author,
      }),
    ),
  );
});

export const loadConversationSource = (ref: ConversationSourceRef) =>
  Match.value(ref).pipe(
    Match.when({ kind: "post" }, ({ id }) => loadPostSource(id)),
    Match.when({ kind: "reply" }, ({ id }) => loadReplySource(id)),
    Match.exhaustive,
  );
