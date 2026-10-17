import type { Prisma } from "@reintersect/database/generatedClient";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { conversationTurnStateSelect } from "@reintersect/database/turnState";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Array, Effect, Option } from "effect";
import { VIEW_REACTIONS_ARGS } from "#connect/viewReactions";
import { DbError } from "#errors/index";

export const PUBLIC_CHAT_MESSAGE_LIMIT = 1000;

export const PUBLIC_FILE_INCLUDE = {
  member: { select: { organizationId: true } },
  videoAsset: {
    select: {
      status: true,
      playbackId: true,
      staticRenditionStatus: true,
      durationMs: true,
      aspectRatio: true,
    },
  },
} satisfies Prisma.FileUploadInclude;

export type PublicFileRow = Prisma.FileUploadGetPayload<{ include: typeof PUBLIC_FILE_INCLUDE }>;

const REPLY_TARGET_SELECT = {
  id: true,
  content: true,
  internal: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export const PUBLIC_MESSAGE_SELECT = {
  id: true,
  postId: true,
  content: true,
  createdAt: true,
  saidAt: true,
  editedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  reactions: VIEW_REACTIONS_ARGS,
  replyToMessage: { select: REPLY_TARGET_SELECT },
  repliesTo: { select: REPLY_TARGET_SELECT },
  attachments: { where: { status: "Uploaded" }, include: PUBLIC_FILE_INCLUDE },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export type PublicMessageRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof PUBLIC_MESSAGE_SELECT;
}>;

export const VISIBLE_MESSAGE_WHERE = {
  internal: false,
  OR: [{ repliesToId: null }, { repliesTo: { internal: false } }],
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const PUBLIC_POST_WHERE = {
  appStreamId: null,
  mergedIntoPostId: null,
  OR: [
    { author: { kind: { notIn: ["app", "agent"] } } },
    { fromChat: true, comments: { some: VISIBLE_MESSAGE_WHERE } },
  ],
} satisfies Prisma.TeamMessageBoardPostWhereInput;

const PUBLIC_EVENT_SELECT = {
  id: true,
  kind: true,
  decisionId: true,
  reply: { select: PUBLIC_MESSAGE_SELECT },
  decision: { select: { id: true, titleText: true } },
  call: {
    select: {
      id: true,
      title: true,
      startedAt: true,
      durationSeconds: true,
      _count: { select: { participants: true } },
    },
  },
  agentConversation: {
    select: {
      id: true,
      title: true,
      ...conversationTurnStateSelect,
      member: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

export type PublicEventRow = Prisma.TeamMessageBoardPostEventGetPayload<{
  select: typeof PUBLIC_EVENT_SELECT;
}>;

const visibleReplyEvents = (postId: string) =>
  ({
    rootPostId: postId,
    kind: "reply",
    reply: VISIBLE_MESSAGE_WHERE,
  }) satisfies Prisma.TeamMessageBoardPostEventWhereInput;

const visibleEvents = (postId: string) =>
  ({
    rootPostId: postId,
    OR: [
      { kind: "reply", reply: VISIBLE_MESSAGE_WHERE },
      { kind: { in: ["postResolved", "postDecisionUpdated"] }, decisionId: { not: null } },
      {
        kind: { in: ["callStarted", "callEnded", "callMoved", "callTopic"] },
        call: { status: { not: "cancelled" } },
      },
      { kind: "agentExecutionStarted", agentConversation: { deletedAt: null } },
    ],
  }) satisfies Prisma.TeamMessageBoardPostEventWhereInput;

const rowsFailure = () => new DbError({ message: "Failed to load the shared messages" });

export const loadPublicConversationEvents = Effect.fn("publicLinks.snapshot.conversationEvents")(
  function* (postId: string) {
    const db = yield* PrismaService;

    const [latest, replyCount] = yield* Effect.all(
      [
        db.teamMessageBoardPostEvent.findMany({
          where: visibleEvents(postId),
          orderBy: [{ sortPath: "desc" }, { id: "desc" }],
          take: PUBLIC_CHAT_MESSAGE_LIMIT,
          select: PUBLIC_EVENT_SELECT,
        }),
        db.teamMessageBoardPostEvent.count({ where: visibleReplyEvents(postId) }),
      ],
      { concurrency: 2 },
    ).pipe(Effect.mapError(rowsFailure));

    const events = Array.reverse(latest);
    const shownReplies = Array.filter(events, ({ reply }) => reply !== null).length;

    return { events, replyCount, omitted: Math.max(0, replyCount - shownReplies) };
  },
);

export const countPublicMessages = Effect.fn("publicLinks.snapshot.messageCount")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostEvent
    .count({ where: visibleReplyEvents(postId) })
    .pipe(Effect.mapError(rowsFailure));
});

export interface LoadPublicMessageOptions {
  readonly messageId: string;
  readonly organizationId: string;
}

export const loadPublicMessage = Effect.fn("publicLinks.snapshot.message")(function* ({
  messageId,
  organizationId,
}: LoadPublicMessageOptions) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { id: messageId, ...VISIBLE_MESSAGE_WHERE, team: { orgId: organizationId } },
      select: {
        ...PUBLIC_MESSAGE_SELECT,
        teamId: true,
        post: {
          select: {
            id: true,
            title: true,
            aiGeneratedTitle: true,
            card: { select: { titleText: true } },
          },
        },
      },
    })
    .pipe(Effect.mapError(rowsFailure));
  const message = yield* Option.fromNullable(row).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );
  const teamId = yield* Option.fromNullable(message.teamId).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );

  return { ...message, teamId };
});

export interface LoadQuotedMessagesOptions {
  readonly postId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export const loadQuotedMessages = Effect.fn("publicLinks.snapshot.quotedMessages")(function* ({
  postId,
  messageIds,
}: LoadQuotedMessagesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return [];

  return yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: Array.dedupe(messageIds) }, postId, ...VISIBLE_MESSAGE_WHERE },
      select: PUBLIC_MESSAGE_SELECT,
    })
    .pipe(Effect.mapError(rowsFailure));
});
