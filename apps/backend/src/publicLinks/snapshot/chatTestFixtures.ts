import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { plainTitleDocument } from "@reintersect/tiptap/server";
import { Effect } from "effect";
import { createFileUpload } from "#__test__/fileUpload";
import { paragraphDocument, seedAgentActor } from "#connect/viewTestFixtures";

export const text = (value: string) => ({ type: "text", text: value });

export const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "paragraph",
  content: [...content],
});

export const documentOf = (...content: ReadonlyArray<object>) => ({
  type: "doc",
  content: [...content],
});

export const replyQuote = (id: string, excerpt: string) => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [paragraph(text(excerpt))],
});

export const postMention = (id: string, label: string) => ({
  type: "mention",
  attrs: { itemType: "post", id, text: label, emoji: null, contextLabel: null },
});

export const agentBlock = (kind: "run" | "decision" | "chat", id: string) => ({
  type: "agentBlock",
  attrs: { kind, id },
});

export const uploadNode = (type: "image" | "file" | "video", id: string) => ({
  type,
  attrs: { id, src: id, title: "upload", size: 1024, type: "application/octet-stream" },
});

export interface SeedChatConversationOptions {
  readonly teamId: string;
  readonly title: string;
  readonly createdAt: Date;
  readonly authorId?: string;
  readonly content?: object;
}

export const seedChatConversation = Effect.fn("test.seedChatConversation")(function* ({
  teamId,
  title,
  createdAt,
  authorId,
  content,
}: SeedChatConversationOptions) {
  const db = yield* PrismaService;

  yield* seedAgentActor;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      createdAt,
      authorId: authorId ?? CIRCLE_AGENT_ACTOR_ID,
      fromChat: authorId === undefined,
      title: plainTitleDocument(title),
      content: content ?? documentOf(),
    },
  });

  yield* db.conversationCard.create({
    data: { id: post.id, teamId, titleText: title, lastMessageAt: createdAt },
  });

  return post.id;
});

export interface SeedChatMessageOptions {
  readonly teamId: string;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly text: string;
  readonly postId?: string;
  readonly internal?: boolean;
  readonly replyToMessageId?: string;
  readonly content?: object;
}

export const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  teamId,
  authorId,
  createdAt,
  text: body,
  postId,
  internal = false,
  replyToMessageId,
  content,
}: SeedChatMessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.create({
    data: {
      teamId,
      postId: postId ?? null,
      authorId,
      createdAt,
      internal,
      replyToMessageId: replyToMessageId ?? null,
      filing: postId === undefined ? "pending" : "explicit",
      content: content ?? paragraphDocument(body),
    },
  });

  if (postId !== undefined) {
    const eventId = createUlid(createdAt.getTime());

    yield* db.teamMessageBoardPostEvent.create({
      data: {
        id: eventId,
        kind: "reply",
        rootPostId: postId,
        sortPath: eventId,
        replyId: message.id,
      },
    });
  }

  return message.id;
});

export interface SeedMessageFileOptions {
  readonly messageId: string;
  readonly teamId: string;
  readonly fileName: string;
  readonly mimeType: string;
}

export const seedMessageFile = ({
  messageId,
  teamId,
  fileName,
  mimeType,
}: SeedMessageFileOptions) =>
  createFileUpload({
    fileName,
    mimeType,
    teamId,
    commentId: messageId,
    uploadLocation: "Comment",
    locationId: messageId,
  });

export interface SeedConversationEventOptions {
  readonly postId: string;
  readonly kind: "callStarted" | "callTopic" | "agentExecutionStarted";
  readonly createdAt: Date;
  readonly callId?: string;
  readonly callTopicIndex?: number;
  readonly agentConversationId?: string;
}

export const seedConversationEvent = Effect.fn("test.seedConversationEvent")(function* ({
  postId,
  createdAt,
  ...event
}: SeedConversationEventOptions) {
  const db = yield* PrismaService;

  const id = createUlid(createdAt.getTime());

  yield* db.teamMessageBoardPostEvent.create({
    data: { id, rootPostId: postId, sortPath: id, ...event },
  });

  return id;
});

export interface SeedConversationCallOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly title: string;
  readonly startedAt: Date;
}

export const seedConversationCall = Effect.fn("test.seedConversationCall")(function* ({
  teamId,
  postId,
  title,
  startedAt,
}: SeedConversationCallOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      title,
      startedAt,
      durationSeconds: 1500,
      shareToken: id,
      roomName: `call_${id}`,
      liveHeadline: "Margins are the real blocker",
    },
  });

  return id;
});
