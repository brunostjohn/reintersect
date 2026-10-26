import type { ActivityReasonEntry } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { activitySubjectKey, NotificationKeys } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { BRUNO_CTX, createServerTestLayer } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { notificationsServerMutators } from "#mutations/server/notifications";

const AT = new Date("2026-10-11T09:00:00Z");

const MOVED: ActivityReasonEntry = {
  reason: "movedFromDm",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-moved",
  target: "moved-message-1",
  verb: null,
};

const WAITING: ActivityReasonEntry = {
  reason: "waitingOnYou",
  tier: "needsYou",
  actorId: FABIA_MEMBER_ID,
  at: AT.getTime(),
  sourceKey: "n-waiting",
  target: null,
  verb: "answer",
};

const seedItem = Effect.fn("test.seedItem")(function* (postId: string, entry: ActivityReasonEntry) {
  const db = yield* PrismaService;

  yield* db.activityItem.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      subjectKey: activitySubjectKey("conversation", postId),
      subjectKind: "conversation",
      subjectId: postId,
      tier: entry.tier,
      reason: entry.reason,
      reasonActorId: entry.actorId,
      reasonAt: AT,
      reasons: [entry],
      sourceKeys: [entry.sourceKey],
      primaryVerb: entry.verb,
      lastEventAt: AT,
    },
  });
});

const itemOn = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: {
        memberId_subjectKey: {
          memberId: BRUNO_MEMBER_ID,
          subjectKey: activitySubjectKey("conversation", postId),
        },
      },
      select: { state: true, reason: true, sourceKeys: true },
    }),
  );

const readConversation = (postId: string) =>
  runInServerTransaction(
    notificationsServerMutators.markReadByReadKey.effect({
      args: { readKey: NotificationKeys.post(postId) },
      ctx: BRUNO_CTX,
    }),
  );

describe("[zero.server] notifications.markReadByReadKey on a conversation", () => {
  it.effect(
    "settles a conversation moved from a DM and keeps one that is waiting on the reader",
    Effect.fn(
      function* () {
        yield* seedItem("post-moved", MOVED);
        yield* seedItem("post-waiting", WAITING);

        yield* readConversation("post-moved");
        yield* readConversation("post-waiting");

        expect(yield* itemOn("post-moved")).toStrictEqual({
          state: "seen",
          reason: "movedFromDm",
          sourceKeys: ["n-moved"],
        });
        expect(yield* itemOn("post-waiting")).toStrictEqual({
          state: "seen",
          reason: "waitingOnYou",
          sourceKeys: ["n-waiting"],
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

const seedChatBornConversation = Effect.fn("test.seedChatBornConversation")(function* () {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: {},
      content: {},
      fromChat: true,
    },
  });
  yield* db.teamMessageBoardPostSubscriber.createMany({
    data: Array.map(
      [ALL_HANDS_OWNER_TEAM_MEMBER_ID, ALL_HANDS_MEMBER_TEAM_MEMBER_ID],
      (teamMemberId) => ({ id: createId(), postId, teamMemberId, hasUnreadActivity: true }),
    ),
  });

  return postId;
});

const unreadFlagOf = (postId: string, teamMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostSubscriber.findUniqueOrThrow({
      where: { postId_teamMemberId: { postId, teamMemberId } },
      select: { hasUnreadActivity: true },
    }),
  );

describe("[zero.server] notifications.markReadByReadKey on a chat circle conversation", () => {
  it.effect(
    "marks a chat-born conversation with no feed event read for the reader only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedChatBornConversation();

        yield* readConversation(postId);

        expect(yield* db.teamMessageBoardEvent.findFirst({ where: { postId } })).toBeNull();
        expect(yield* unreadFlagOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: false,
        });
        expect(yield* unreadFlagOf(postId, ALL_HANDS_MEMBER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves the flag alone in a circle that is set to conversations only",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedChatBornConversation();

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });
        yield* readConversation(postId);

        expect(yield* unreadFlagOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "does nothing for a key that isn't a conversation",
    Effect.fn(
      function* () {
        const postId = yield* seedChatBornConversation();

        yield* runInServerTransaction(
          notificationsServerMutators.markReadByReadKey.effect({
            args: { readKey: NotificationKeys.team(ALL_HANDS_TEAM_ID) },
            ctx: BRUNO_CTX,
          }),
        );

        expect(yield* unreadFlagOf(postId, ALL_HANDS_OWNER_TEAM_MEMBER_ID)).toStrictEqual({
          hasUnreadActivity: true,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
