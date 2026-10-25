import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect } from "effect";

export const TOOL_CIRCLE = {
  id: "tool-chat-circle",
  emoji: "💬",
  name: "Tool chat",
  slug: "tool-chat",
};

export const OUTSIDER_CONTEXT = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

export const BASE_MS = Date.parse("2026-10-05T09:00:00.000Z");

export const minute = (value: number) => new Date(BASE_MS + value * 60_000);

export const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const EMPTY_DOCUMENT = { type: "doc", content: [{ type: "paragraph" }] };

export const seedToolCircle = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      ...TOOL_CIRCLE,
      orgId: REINTERSECT_ORG_ID,
      teamMembers: {
        create: [
          { memberId: BRUNO_MEMBER_ID, role: "owner" },
          { memberId: FABIA_MEMBER_ID, role: "member" },
        ],
      },
      head: { create: { createdAt: new Date() } },
    },
  });
});

export interface CardMemberFixture {
  readonly memberId: string;
  readonly participant?: boolean;
  readonly waitingOn?: boolean;
}

export interface CardConversationFixture {
  readonly id: string;
  readonly title: string;
  readonly lastMessageAt: Date;
  readonly phase?: ConversationPhase;
  readonly phaseChangedAt?: Date;
  readonly whereStands?: string;
  readonly waitingWhy?: string;
  readonly agreedStatement?: string;
  readonly openQuestions?: ReadonlyArray<{
    readonly messageId: string;
    readonly askedBy: string;
    readonly addressedTo: ReadonlyArray<string>;
  }>;
  readonly members?: ReadonlyArray<CardMemberFixture>;
}

export const seedCardConversation = Effect.fn("test.seedCardConversation")(function* ({
  id,
  title,
  lastMessageAt,
  phase = "discussing",
  phaseChangedAt = lastMessageAt,
  whereStands,
  waitingWhy,
  agreedStatement,
  openQuestions = [],
  members = [],
}: CardConversationFixture) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      authorId: BRUNO_MEMBER_ID,
      content: EMPTY_DOCUMENT,
      teamId: TOOL_CIRCLE.id,
      title: textDocument(""),
      aiGeneratedTitle: title,
      fromChat: true,
      createdAt: minute(0),
    },
  });
  yield* db.conversationCard.create({
    data: {
      id,
      teamId: TOOL_CIRCLE.id,
      titleText: title,
      phase,
      phaseChangedAt,
      whereStands,
      waitingWhy,
      agreedStatement,
      openQuestions: Array.map(openQuestions, (question) => ({
        ...question,
        addressedTo: [...question.addressedTo],
      })),
      lastMessageAt,
      createdAt: minute(0),
    },
  });
  yield* db.conversationMember.createMany({
    data: Array.map(members, ({ memberId, participant = true, waitingOn = false }) => ({
      id: `${id}_${memberId}`,
      teamId: TOOL_CIRCLE.id,
      postId: id,
      memberId,
      participant,
      waitingOn,
    })),
  });

  return id;
});

export interface LegacyPostFixture {
  readonly id: string;
  readonly title: string;
  readonly createdAt: Date;
}

export const seedLegacyPost = Effect.fn("test.seedLegacyPost")(function* ({
  id,
  title,
  createdAt,
}: LegacyPostFixture) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument(`${title} body`),
      teamId: TOOL_CIRCLE.id,
      title: textDocument(title),
      createdAt,
    },
  });

  return id;
});

export interface ChatMessageFixture {
  readonly id: string;
  readonly text: string;
  readonly at: Date;
  readonly authorId?: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
  readonly internal?: boolean;
  readonly inStream?: boolean;
  readonly uploadStaged?: boolean;
}

export const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  id,
  text,
  at,
  authorId = BRUNO_MEMBER_ID,
  postId,
  replyToMessageId,
  internal = false,
  inStream = true,
  uploadStaged = false,
}: ChatMessageFixture) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      authorId,
      content: textDocument(text),
      teamId: TOOL_CIRCLE.id,
      postId,
      replyToMessageId,
      internal,
      uploadStaged,
      filing: postId === undefined ? "pending" : "machine",
      createdAt: at,
    },
  });
  yield* Effect.when(
    db.circleStreamEntry.create({
      data: {
        id: deterministicUlid(at.getTime(), id),
        teamId: TOOL_CIRCLE.id,
        kind: "message",
        messageId: id,
        createdAt: at,
      },
    }),
    () => inStream && !uploadStaged,
  );

  return id;
});
