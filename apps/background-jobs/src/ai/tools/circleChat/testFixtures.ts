import type { ConversationPhase } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";

export const CHAT_BASE_MS = Date.parse("2026-10-12T09:00:00.000Z");

export const atMinute = (minute: number) => new Date(CHAT_BASE_MS + minute * 60_000);

interface SeedChatCircleOptions {
  readonly slug: string;
  readonly memberIds?: ReadonlyArray<string>;
}

export const seedChatCircle = Effect.fn("test.circleChat.circle")(function* ({
  slug,
  memberIds = [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
}: SeedChatCircleOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team.create({
    data: {
      id: createId(),
      name: slug,
      slug,
      emoji: "💬",
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
    select: { id: true },
  });

  yield* db.teamMember.createMany({
    data: Array.map(memberIds, (memberId) => ({
      teamId: team.id,
      memberId,
      role: "member" as const,
    })),
  });

  return team.id;
});

type StreamEntryFixture = { readonly teamId: string; readonly minute: number } & (
  | { readonly kind: "message"; readonly messageId: string }
  | { readonly kind: "conversation"; readonly postId: string }
  | { readonly kind: "call"; readonly callId: string }
);

const streamEntry = Effect.fn("test.circleChat.streamEntry")(function* (data: StreamEntryFixture) {
  const db = yield* PrismaService;

  const { minute, ...entry } = data;
  const createdAt = atMinute(minute);
  const created = yield* db.circleStreamEntry.create({
    data: { id: createUlid(createdAt.getTime()), createdAt, ...entry },
    select: { id: true },
  });

  return created.id;
});

export interface SeedChatMessageOptions {
  readonly teamId: string;
  readonly id: string;
  readonly text: string;
  readonly minute: number;
  readonly authorId?: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
  readonly internal?: boolean;
}

export const seedChatMessage = Effect.fn("test.circleChat.message")(function* ({
  teamId,
  id,
  text,
  minute,
  authorId = BRUNO_MEMBER_ID,
  postId,
  replyToMessageId,
  internal = false,
}: SeedChatMessageOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId,
      postId: postId ?? null,
      authorId,
      replyToMessageId: replyToMessageId ?? null,
      internal,
      filing: postId === undefined ? "pending" : "machine",
      content: textDocument(text),
      createdAt: atMinute(minute),
    },
  });

  return yield* streamEntry({ teamId, minute, kind: "message", messageId: id });
});

export interface SeedChatConversationOptions {
  readonly teamId: string;
  readonly id: string;
  readonly title: string;
  readonly minute: number;
  readonly phase?: ConversationPhase;
}

export const seedChatConversation = Effect.fn("test.circleChat.conversation")(function* ({
  teamId,
  id,
  title,
  minute,
  phase = "discussing",
}: SeedChatConversationOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(""),
      content: textDocument(""),
      fromChat: true,
      createdAt: atMinute(minute),
    },
  });
  yield* db.conversationCard.create({ data: { id, teamId, titleText: title, phase } });

  return yield* streamEntry({ teamId, minute, kind: "conversation", postId: id });
});

export interface SeedChatCallOptions {
  readonly teamId: string;
  readonly id: string;
  readonly title: string;
  readonly minute: number;
}

export const seedChatCall = Effect.fn("test.circleChat.call")(function* ({
  teamId,
  id,
  title,
  minute,
}: SeedChatCallOptions) {
  const db = yield* PrismaService;

  const postId = `${id}-post`;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(title),
      content: textDocument(""),
      fromChat: true,
      createdAt: atMinute(minute),
    },
  });
  yield* db.call.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      title,
      shareToken: `${id}-share`,
      roomName: `call_${id}`,
    },
  });

  return yield* streamEntry({ teamId, minute, kind: "call", callId: id });
});

export const seedAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  const actor = yield* db.actor.create({
    data: { id: createId(), kind: "agent", displayName: "Reintersect" },
    select: { id: true },
  });

  return actor.id;
});

export interface SeedAppStreamOptions {
  readonly teamId: string;
  readonly name: string;
  readonly minute: number;
}

export const seedAppStream = Effect.fn("test.circleChat.appStream")(function* ({
  teamId,
  name,
  minute,
}: SeedAppStreamOptions) {
  const db = yield* PrismaService;

  const stream = yield* db.appStream.create({
    data: { id: createId(), teamId, name, createdAt: atMinute(minute) },
    select: { id: true },
  });
  const actor = yield* db.actor.create({
    data: { id: createId(), kind: "app", appStreamId: stream.id, personaKey: "" },
    select: { id: true },
  });

  return { appStreamId: stream.id, actorId: actor.id };
});

export interface SeedAppEventOptions {
  readonly teamId: string;
  readonly app: { readonly appStreamId: string; readonly actorId: string };
  readonly postId: string;
  readonly text: string;
  readonly minute: number;
}

interface LogEntryFixture extends Omit<SeedAppEventOptions, "text"> {
  readonly commentId?: string;
}

const logEntry = Effect.fn("test.circleChat.logEntry")(function* (options: LogEntryFixture) {
  const db = yield* PrismaService;

  const createdAt = atMinute(options.minute);
  const entry = yield* db.appStreamLogEntry.create({
    data: {
      id: createUlid(createdAt.getTime()),
      teamId: options.teamId,
      appStreamId: options.app.appStreamId,
      postId: options.postId,
      commentId: options.commentId ?? null,
      createdAt,
    },
    select: { id: true },
  });

  return entry.id;
});

export interface SeedAppThreadOptions extends SeedAppEventOptions {
  readonly title: string;
}

export const seedAppThread = Effect.fn("test.circleChat.appThread")(function* (
  options: SeedAppThreadOptions,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: options.postId,
      teamId: options.teamId,
      authorId: options.app.actorId,
      appStreamId: options.app.appStreamId,
      title: textDocument(options.title),
      content: textDocument(options.text),
      createdAt: atMinute(options.minute),
    },
  });

  return yield* logEntry(options);
});

export interface SeedAppReplyOptions extends SeedAppEventOptions {
  readonly commentId: string;
}

export const seedAppReply = Effect.fn("test.circleChat.appReply")(function* (
  options: SeedAppReplyOptions,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: options.commentId,
      postId: options.postId,
      authorId: options.app.actorId,
      content: textDocument(options.text),
      createdAt: atMinute(options.minute),
    },
  });

  return yield* logEntry(options);
});

export interface MoveAppThreadOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly minute: number;
}

export const moveAppThreadToChat = Effect.fn("test.circleChat.moveAppThread")(function* ({
  teamId,
  postId,
  minute,
}: MoveAppThreadOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { promotedAt: atMinute(minute) },
  });

  return yield* streamEntry({ teamId, minute, kind: "conversation", postId });
});
