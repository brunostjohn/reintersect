import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runTransaction } from "#__test__/index";
import {
  adjustPostCounts,
  ensureConversationState,
  ensurePostCounts,
  updateConversationState,
} from "#mutations/turnState";

const LEGACY_UPDATED_AT = new Date(Date.UTC(2020, 0, 1));

const REQUESTED_AT = new Date(Date.UTC(2020, 0, 1, 0, 1));

const LAST_APP_ACTIVITY_AT = new Date(Date.UTC(2020, 4, 1));

const seedLegacyConversation = Effect.fn("test.seedLegacyConversation")(function* (
  running: boolean,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      updatedAt: LEGACY_UPDATED_AT,
      legacyEventCount: 7,
      legacyMessageCount: 5,
      ...(running && {
        legacyOngoingStreamId: "stream-legacy",
        legacyGenerationRequestedAt: REQUESTED_AT,
        legacyGenerationRequestedById: BRUNO_MEMBER_ID,
        legacyHasError: true,
      }),
    },
  });

  return id;
});

const seedLegacyPost = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostCounts.deleteMany({ where: { id: ALL_HANDS_DISCUSSION_POST_ID } });

  return yield* db.teamMessageBoardPost.update({
    where: { id: ALL_HANDS_DISCUSSION_POST_ID },
    data: {
      legacyCommentCount: 4,
      legacyEventCount: 6,
      legacyAppEventCount: 3,
      lastAppActivityAt: LAST_APP_ACTIVITY_AT,
    },
    select: { updatedAt: true },
  });
});

describe("ensureConversationState", () => {
  it.effect("creates the state row from the legacy columns and idles the parent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation(true);

      const ensured = yield* runTransaction(ensureConversationState(id));
      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });
      const parent = yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id } });

      expect(
        Option.map(ensured, ({ ongoingStreamId, eventCount }) => ({
          ongoingStreamId,
          eventCount,
        })),
      ).toStrictEqual(Option.some({ ongoingStreamId: "stream-legacy", eventCount: 7 }));
      expect(state).toMatchObject({
        ongoingStreamId: "stream-legacy",
        generationRequestedAt: REQUESTED_AT,
        generationRequestedById: BRUNO_MEMBER_ID,
        hasError: true,
        eventCount: 7,
        messageCount: 5,
        updatedAt: LEGACY_UPDATED_AT,
      });
      expect(parent).toMatchObject({
        legacyOngoingStreamId: null,
        legacyGenerationRequestedAt: null,
        legacyGenerationRequestedById: null,
        legacyHasError: false,
        legacyEventCount: 7,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns the existing state row without touching the parent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation(false);

      yield* db.memberAgentConversationState.create({
        data: { id, eventCount: 12, messageCount: 9 },
      });
      yield* db.memberAgentConversation.update({
        where: { id },
        data: { legacyHasError: true },
      });

      const ensured = yield* runTransaction(ensureConversationState(id));
      const parent = yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id } });

      expect(
        Option.map(ensured, ({ eventCount, hasError }) => ({ eventCount, hasError })),
      ).toStrictEqual(Option.some({ eventCount: 12, hasError: false }));
      expect(parent.legacyHasError).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns none for a conversation that does not exist", () =>
    Effect.gen(function* () {
      const ensured = yield* runTransaction(ensureConversationState(createId()));

      expect(Option.isNone(ensured)).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("updateConversationState", () => {
  it.effect("ensures a missing state row, then writes the patch and a fresh updatedAt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation(true);

      yield* runTransaction(
        updateConversationState({ id, ongoingStreamId: null, generationRequestedAt: null }),
      );

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });

      expect(state).toMatchObject({
        ongoingStreamId: null,
        generationRequestedAt: null,
        hasError: true,
        eventCount: 7,
      });
      expect(state.updatedAt.getTime()).toBeGreaterThan(LEGACY_UPDATED_AT.getTime());
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("post counts", () => {
  it.effect("creates the counts row from the legacy counters once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const post = yield* seedLegacyPost;

      const first = yield* runTransaction(ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID));

      yield* db.teamMessageBoardPost.update({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        data: { legacyCommentCount: 40 },
      });

      const second = yield* runTransaction(ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID));
      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(Option.map(first, ({ commentCount }) => commentCount)).toStrictEqual(Option.some(4));
      expect(Option.map(second, ({ commentCount }) => commentCount)).toStrictEqual(Option.some(4));
      expect(counts).toStrictEqual({
        id: ALL_HANDS_DISCUSSION_POST_ID,
        commentCount: 4,
        eventCount: 6,
        appEventCount: 3,
        lastAppEventAt: LAST_APP_ACTIVITY_AT,
        updatedAt: post.updatedAt,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("adjusts from the legacy counters, clamps at zero and stamps updatedAt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPost;
      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: -10,
        }),
      );

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ commentCount: 5, eventCount: 0, appEventCount: 3 });
      expect(counts.updatedAt.getTime()).toBeGreaterThan(LEGACY_UPDATED_AT.getTime());
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("applies and clamps the app event delta", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPost;
      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: -1,
          eventDelta: -1,
          appEventDelta: -1,
        }),
      );

      const removed = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 0,
          eventDelta: 0,
          appEventDelta: -10,
        }),
      );

      const clamped = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(removed).toMatchObject({ commentCount: 3, eventCount: 5, appEventCount: 2 });
      expect(clamped.appEventCount).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("stamps a later activity time instead of now", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const post = yield* seedLegacyPost;
      const activityAt = new Date(post.updatedAt.getTime() + 60_000);

      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: -1,
          eventDelta: -1,
          activityAt: activityAt.getTime(),
        }),
      );

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ commentCount: 3, eventCount: 5, updatedAt: activityAt });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the newest stamp when an older activity lands after a newer one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const post = yield* seedLegacyPost;
      const newer = new Date(post.updatedAt.getTime() + 120_000);
      const older = new Date(post.updatedAt.getTime() + 60_000);

      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: 1,
          activityAt: newer.getTime(),
        }),
      );
      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: 1,
          activityAt: older.getTime(),
        }),
      );

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ commentCount: 6, eventCount: 8, updatedAt: newer });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("stamps the last app event only for app events, and never backwards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const post = yield* seedLegacyPost;
      const at = (offset: number) => post.updatedAt.getTime() + offset;

      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: 1,
          appEventDelta: 1,
          activityAt: at(120_000),
        }),
      );
      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: 1,
          activityAt: at(180_000),
        }),
      );
      yield* runTransaction(
        adjustPostCounts({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentDelta: 1,
          eventDelta: 1,
          appEventDelta: 1,
          activityAt: at(60_000),
        }),
      );

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({
        appEventCount: 5,
        lastAppEventAt: new Date(at(120_000)),
        updatedAt: new Date(at(180_000)),
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("fails like the old post counter when the post does not exist", () =>
    Effect.gen(function* () {
      const result = yield* runTransaction(
        adjustPostCounts({ postId: createId(), commentDelta: 1, eventDelta: 1 }),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
