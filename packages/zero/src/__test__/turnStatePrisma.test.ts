import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  adjustPostCounts,
  ensureAppStreamActivity,
  ensureAppStreamActivityMany,
  ensureConversationState,
  ensureConversationStateMany,
  ensurePostCounts,
  liveGenerationStateWhere,
  recordAppStreamEvent,
  recountConversationState,
  updateConversationState,
} from "@reintersect/database/turnState";
import { Effect, Schema } from "effect";
import { createAllDbsLayer } from "#__test__/index";

const LEGACY_UPDATED_AT = new Date(Date.UTC(2020, 0, 1));

const REQUESTED_AT = new Date(Date.UTC(2020, 0, 1, 0, 1));

const PAUSED_AT = new Date(Date.UTC(2020, 0, 1, 0, 2));

const ACTIVITY_AT = new Date(Date.UTC(2020, 5, 1));

const LAST_APP_ACTIVITY_AT = new Date(Date.UTC(2020, 4, 1));

const LEGACY_LAST_EVENT_AT = new Date(Date.UTC(2020, 2, 1));

const EARLIER_EVENT_AT = new Date(Date.UTC(2020, 1, 1));

const LATER_EVENT_AT = new Date(Date.UTC(2020, 3, 1));

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

interface SeedLegacyConversationOptions {
  readonly running: boolean;
  readonly deletedAt?: Date;
}

const seedLegacyConversation = Effect.fn("test.seedLegacyConversation")(function* ({
  running,
  deletedAt,
}: SeedLegacyConversationOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      deletedAt,
      updatedAt: LEGACY_UPDATED_AT,
      legacyEventCount: 7,
      legacyMessageCount: 5,
      legacyTodoListVersion: "todo-v1",
      ...(running && {
        legacyOngoingStreamId: "stream-legacy",
        legacyGenerationRequestedAt: REQUESTED_AT,
        legacyGenerationRequestedById: BRUNO_MEMBER_ID,
        legacyHasError: true,
        legacyQueuePausedAt: PAUSED_AT,
      }),
    },
  });

  return id;
});

const conversationCtid = Effect.fn("test.conversationCtid")(function* (id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "MemberAgentConversation" WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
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

const seedLegacyAppStream = Effect.fn("test.seedLegacyAppStream")(function* (
  legacyLastEventAt: Date | null,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.appStream.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      name: "Deploys",
      updatedAt: LEGACY_UPDATED_AT,
      legacyLastEventAt,
      legacyEventCount: legacyLastEventAt === null ? 0 : 5,
    },
  });

  return id;
});

const appStreamCtid = Effect.fn("test.appStreamCtid")(function* (id: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "AppStream" WHERE "id" = ${id}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

describe("ensureConversationState", () => {
  it.effect("copies the legacy columns into a missing state row and idles the parent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation({ running: true });

      const created = yield* ensureConversationState(id);
      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });
      const parent = yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id } });

      expect(created).toBe(true);
      expect(state).toStrictEqual({
        id,
        ongoingStreamId: "stream-legacy",
        generationRequestedAt: REQUESTED_AT,
        generationRequestedById: BRUNO_MEMBER_ID,
        hasError: true,
        queuePausedAt: PAUSED_AT,
        eventCount: 7,
        messageCount: 5,
        todos: null,
        todoListVersion: "todo-v1",
        todoListCompletedAt: null,
        updatedAt: LEGACY_UPDATED_AT,
      });
      expect(parent).toMatchObject({
        legacyOngoingStreamId: null,
        legacyGenerationRequestedAt: null,
        legacyGenerationRequestedById: null,
        legacyHasError: false,
        legacyQueuePausedAt: null,
        legacyEventCount: 7,
        legacyMessageCount: 5,
        updatedAt: LEGACY_UPDATED_AT,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves an idle parent row untouched", () =>
    Effect.gen(function* () {
      const id = yield* seedLegacyConversation({ running: false });
      const before = yield* conversationCtid(id);

      const created = yield* ensureConversationState(id);
      const after = yield* conversationCtid(id);

      expect(created).toBe(true);
      expect(after).toBe(before);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("skips a conversation whose state row already exists", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation({ running: false });

      yield* ensureConversationState(id);
      yield* db.memberAgentConversation.update({
        where: { id },
        data: { legacyHasError: true, legacyEventCount: 99 },
      });

      const before = yield* conversationCtid(id);
      const created = yield* ensureConversationState(id);
      const after = yield* conversationCtid(id);
      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });

      expect(created).toBe(false);
      expect(after).toBe(before);
      expect(state).toMatchObject({ hasError: false, eventCount: 7 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("creates only the missing rows of a batch and ignores unknown ids", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const existing = yield* seedLegacyConversation({ running: false });
      const missing = yield* seedLegacyConversation({ running: true });

      yield* ensureConversationState(existing);

      const created = yield* ensureConversationStateMany([missing, existing, createId()]);
      const empty = yield* ensureConversationStateMany([]);
      const states = yield* db.memberAgentConversationState.count({
        where: { id: { in: [existing, missing] } },
      });

      expect(created).toBe(1);
      expect(empty).toBe(0);
      expect(states).toBe(2);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("updateConversationState", () => {
  it.effect("ensures a missing state row, applies the guarded write and bumps updatedAt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation({ running: true });

      const missed = yield* updateConversationState({
        conversationId: id,
        where: { ongoingStreamId: "stream-other" },
        data: { ongoingStreamId: null },
      });
      const released = yield* updateConversationState({
        conversationId: id,
        where: { ongoingStreamId: "stream-legacy" },
        data: { ongoingStreamId: null, generationRequestedAt: null, queuePausedAt: null },
      });
      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });

      expect(missed).toBe(0);
      expect(released).toBe(1);
      expect(state).toMatchObject({
        ongoingStreamId: null,
        generationRequestedAt: null,
        generationRequestedById: BRUNO_MEMBER_ID,
        hasError: true,
        queuePausedAt: null,
      });
      expect(state.updatedAt.getTime()).toBeGreaterThan(LEGACY_UPDATED_AT.getTime());
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("writes nothing for a conversation that does not exist", () =>
    Effect.gen(function* () {
      const updated = yield* updateConversationState({
        conversationId: createId(),
        data: { hasError: true },
      });

      expect(updated).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("recountConversationState", () => {
  it.effect("counts top-level events into the state row and bumps its updatedAt", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyConversation({ running: false });
      const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
        data: {
          conversationId: id,
          kind: COMPACTION_SYSTEM_EVENT_KIND,
          data: { status: "pending" },
        },
      });

      yield* db.memberAgentConversationEvent.createMany({
        data: [
          { id: `${id}a`, conversationId: id, sortPath: "a" },
          { id: `${id}b`, conversationId: id, sortPath: "b", parentId: `${id}a` },
          { id: `${id}c`, conversationId: id, sortPath: "c" },
          { id: `${id}d`, conversationId: id, sortPath: "d", systemEventId: systemEvent.id },
        ],
      });
      yield* recountConversationState(id);

      const state = yield* db.memberAgentConversationState.findUniqueOrThrow({ where: { id } });
      const parent = yield* db.memberAgentConversation.findUniqueOrThrow({ where: { id } });

      expect(state).toMatchObject({ eventCount: 3, messageCount: 2 });
      expect(state.updatedAt.getTime()).toBeGreaterThan(LEGACY_UPDATED_AT.getTime());
      expect(parent).toMatchObject({ legacyEventCount: 7, legacyMessageCount: 5 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("liveGenerationStateWhere", () => {
  it.effect("matches running state rows of conversations that are not deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const live = yield* seedLegacyConversation({ running: true });
      const deleted = yield* seedLegacyConversation({ running: true, deletedAt: REQUESTED_AT });
      const idle = yield* seedLegacyConversation({ running: false });

      yield* ensureConversationStateMany([live, deleted, idle]);

      const rows = yield* db.memberAgentConversationState.findMany({
        where: { ...liveGenerationStateWhere, id: { in: [live, deleted, idle] } },
        select: { id: true },
      });

      expect(rows).toStrictEqual([{ id: live }]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("post counts", () => {
  it.effect("copies the legacy counters and the post's updatedAt into a missing counts row", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const post = yield* seedLegacyPost;

      const created = yield* ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID);
      const again = yield* ensurePostCounts(ALL_HANDS_DISCUSSION_POST_ID);
      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(created).toBe(true);
      expect(again).toBe(false);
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

  it.effect("adjusts from the legacy counters when the counts row is missing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedLegacyPost;
      const activityAt = new Date(seeded.updatedAt.getTime() + 60_000);

      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 2,
        activityAt,
      });

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
        select: { legacyCommentCount: true, legacyEventCount: true, legacyAppEventCount: true },
      });

      expect(counts).toMatchObject({
        commentCount: 5,
        eventCount: 8,
        appEventCount: 3,
        updatedAt: activityAt,
      });
      expect(post).toStrictEqual({
        legacyCommentCount: 4,
        legacyEventCount: 6,
        legacyAppEventCount: 3,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the newest stamp when an older activity lands after a newer one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedLegacyPost;
      const newer = new Date(seeded.updatedAt.getTime() + 120_000);
      const older = new Date(seeded.updatedAt.getTime() + 60_000);

      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        activityAt: newer,
      });
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        activityAt: older,
      });

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ commentCount: 6, eventCount: 8, updatedAt: newer });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("stamps the last app event only for app events, and never backwards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seeded = yield* seedLegacyPost;
      const older = new Date(seeded.updatedAt.getTime() + 60_000);
      const newer = new Date(seeded.updatedAt.getTime() + 120_000);
      const reply = new Date(seeded.updatedAt.getTime() + 180_000);

      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        appEventDelta: 1,
        activityAt: newer,
      });
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        activityAt: reply,
      });
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        appEventDelta: 1,
        activityAt: older,
      });

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ appEventCount: 5, lastAppEventAt: newer, updatedAt: reply });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("clamps at zero and stamps the current time without an activity time", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPost;
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 0,
        eventDelta: 0,
        activityAt: ACTIVITY_AT,
      });
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: -100,
        eventDelta: -100,
      });

      const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(counts).toMatchObject({ commentCount: 0, eventCount: 0, appEventCount: 3 });
      expect(counts.updatedAt.getTime()).toBeGreaterThan(ACTIVITY_AT.getTime());
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("applies and clamps the app event delta", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedLegacyPost;
      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 1,
        eventDelta: 1,
        appEventDelta: 1,
      });

      const added = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      yield* adjustPostCounts({
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        commentDelta: 0,
        eventDelta: 0,
        appEventDelta: -10,
      });

      const removed = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
        where: { id: ALL_HANDS_DISCUSSION_POST_ID },
      });

      expect(added.appEventCount).toBe(4);
      expect(removed.appEventCount).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("app stream activity", () => {
  it.effect(
    "copies the legacy columns into a missing activity row without writing the stream",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const id = yield* seedLegacyAppStream(LEGACY_LAST_EVENT_AT);
        const before = yield* appStreamCtid(id);

        const created = yield* ensureAppStreamActivity(id);
        const again = yield* ensureAppStreamActivity(id);
        const after = yield* appStreamCtid(id);
        const activity = yield* db.appStreamActivity.findUniqueOrThrow({ where: { id } });

        expect(created).toBe(true);
        expect(again).toBe(false);
        expect(after).toBe(before);
        expect(activity).toStrictEqual({
          id,
          lastEventAt: LEGACY_LAST_EVENT_AT,
          eventCount: 5,
          updatedAt: LEGACY_UPDATED_AT,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("creates only the missing rows of a batch and ignores unknown ids", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const existing = yield* seedLegacyAppStream(LEGACY_LAST_EVENT_AT);
      const missing = yield* seedLegacyAppStream(null);

      yield* ensureAppStreamActivity(existing);

      const created = yield* ensureAppStreamActivityMany([missing, existing, createId()]);
      const empty = yield* ensureAppStreamActivityMany([]);
      const rows = yield* db.appStreamActivity.count({
        where: { id: { in: [existing, missing] } },
      });

      expect(created).toBe(1);
      expect(empty).toBe(0);
      expect(rows).toBe(2);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("counts each event and never moves the last event time backwards", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyAppStream(LEGACY_LAST_EVENT_AT);

      yield* recordAppStreamEvent({ appStreamId: id, at: LATER_EVENT_AT });

      const later = yield* db.appStreamActivity.findUniqueOrThrow({ where: { id } });

      yield* recordAppStreamEvent({ appStreamId: id, at: EARLIER_EVENT_AT });

      const earlier = yield* db.appStreamActivity.findUniqueOrThrow({ where: { id } });
      const parent = yield* db.appStream.findUniqueOrThrow({
        where: { id },
        select: { legacyLastEventAt: true, legacyEventCount: true },
      });

      expect(later).toMatchObject({ lastEventAt: LATER_EVENT_AT, eventCount: 6 });
      expect(earlier).toMatchObject({ lastEventAt: LATER_EVENT_AT, eventCount: 7 });
      expect(parent).toStrictEqual({
        legacyLastEventAt: LEGACY_LAST_EVENT_AT,
        legacyEventCount: 5,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("starts the clock on a stream that never had an event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyAppStream(null);

      yield* recordAppStreamEvent({ appStreamId: id, at: EARLIER_EVENT_AT });

      const activity = yield* db.appStreamActivity.findUniqueOrThrow({ where: { id } });

      expect(activity).toMatchObject({ lastEventAt: EARLIER_EVENT_AT, eventCount: 1 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("moves the clock without counting when the event delta is zero", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const id = yield* seedLegacyAppStream(LEGACY_LAST_EVENT_AT);

      yield* recordAppStreamEvent({ appStreamId: id, at: LATER_EVENT_AT, eventDelta: 0 });

      const activity = yield* db.appStreamActivity.findUniqueOrThrow({ where: { id } });

      expect(activity).toMatchObject({ lastEventAt: LATER_EVENT_AT, eventCount: 5 });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
