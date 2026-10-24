import type { ProactiveOutcome } from "@reintersect/database/generatedClient";
import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";

export const PROACTIVE_NOW = Date.parse("2031-03-04T12:00:00.000Z");

const HOUR_MS = 60 * 60_000;

export const hoursAgo = (hours: number) => new Date(PROACTIVE_NOW - hours * HOUR_MS);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const seedConversation = Effect.fn("test.proactive.seedConversation")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Digest windows"),
      content: doc("We keep arguing about digest windows."),
    },
  });
  yield* db.conversationCard.create({ data: { id, teamId, titleText: "Digest windows" } });

  return id;
});

export interface ProactiveRowFixture {
  readonly at: Date;
  readonly teamId?: string;
  readonly postId?: string;
  readonly relatedPostId?: string;
  readonly kind?: ProactiveCase;
  readonly messageId?: string;
  readonly mentionedMemberIds?: ReadonlyArray<string>;
  readonly outcome?: ProactiveOutcome;
  readonly scoredAt?: Date;
  readonly dismissedAt?: Date;
  readonly dismissedByMemberId?: string;
}

export const seedProactive = Effect.fn("test.proactive.seedProactive")(function* ({
  at,
  teamId = ALL_HANDS_TEAM_ID,
  postId,
  kind = "who_knows",
  messageId = createId(),
  mentionedMemberIds = [],
  ...scoring
}: ProactiveRowFixture) {
  const db = yield* PrismaService;

  yield* ensureAgentActor;
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: messageId,
      postId: postId ?? null,
      teamId,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      content: doc("Chiming in"),
      createdAt: at,
    },
  });
  yield* db.proactiveMessage.create({
    data: {
      teamId,
      messageId,
      postId,
      kind,
      mentionedMemberIds: [...mentionedMemberIds],
      createdAt: at,
      ...scoring,
    },
  });
});

export interface ReplyFixture {
  readonly postId: string;
  readonly memberId: string;
  readonly at: Date;
  readonly teamId?: string;
}

export const seedReply = Effect.fn("test.proactive.seedReply")(function* ({
  postId,
  memberId,
  at,
  teamId = ALL_HANDS_TEAM_ID,
}: ReplyFixture) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: createId(),
      postId,
      teamId,
      authorId: memberId,
      content: doc("On it"),
      createdAt: at,
    },
  });
});
