import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Order } from "effect";
import { createAllDbsLayer, queryJoins, queryRelations, runZQL } from "#__test__/index";
import { builder } from "#builder";
import {
  appStreamActivity,
  appStreamsWithEventsSince,
  conversationTurnState,
  failedConversations,
  postCounts,
  runningConversations,
  withAppStreamActivity,
  withConversationState,
  withPostCounts,
} from "#helpers/turnState";

const LEGACY = {
  legacyOngoingStreamId: "stream-legacy",
  legacyGenerationRequestedAt: 1000,
  legacyGenerationRequestedById: "member-legacy",
  legacyHasError: true,
  legacyQueuePausedAt: 2000,
  legacyEventCount: 7,
  legacyMessageCount: 5,
  legacyTodos: null,
  legacyTodoListVersion: "todo-legacy",
  legacyTodoListCompletedAt: null,
};

const STATE = {
  id: "conversation-1",
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount: 12,
  messageCount: 9,
  todos: null,
  todoListVersion: "todo-state",
  todoListCompletedAt: null,
  updatedAt: 3000,
};

describe("conversationTurnState", () => {
  it("reads the related state row when it exists", () => {
    expect(conversationTurnState({ ...LEGACY, state: STATE })).toBe(STATE);
  });

  it("falls back to the legacy columns under their plain names when the state row is missing", () => {
    expect(conversationTurnState({ ...LEGACY, state: undefined })).toStrictEqual({
      ongoingStreamId: "stream-legacy",
      generationRequestedAt: 1000,
      generationRequestedById: "member-legacy",
      hasError: true,
      queuePausedAt: 2000,
      eventCount: 7,
      messageCount: 5,
      todos: null,
      todoListVersion: "todo-legacy",
      todoListCompletedAt: null,
    });
  });
});

describe("postCounts", () => {
  const legacy = {
    legacyCommentCount: 3,
    legacyEventCount: 4,
    legacyAppEventCount: 2,
    lastAppActivityAt: 1500,
  };

  it("reads the related counts row when it exists", () => {
    const counts = {
      id: "post-1",
      commentCount: 8,
      eventCount: 10,
      appEventCount: 6,
      lastAppEventAt: 2500,
      updatedAt: 3000,
    };

    expect(postCounts({ ...legacy, counts })).toBe(counts);
  });

  it("falls back to the legacy counters and app activity time when the counts row is missing", () => {
    expect(postCounts({ ...legacy, counts: undefined })).toStrictEqual({
      commentCount: 3,
      eventCount: 4,
      appEventCount: 2,
      lastAppEventAt: 1500,
    });
  });
});

describe("appStreamActivity", () => {
  const legacy = { legacyLastEventAt: 1000, legacyEventCount: 5 };

  it("reads the related activity row when it exists", () => {
    const activity = { id: "stream-1", lastEventAt: 2000, eventCount: 9, updatedAt: 3000 };

    expect(appStreamActivity({ ...legacy, activity })).toBe(activity);
  });

  it("falls back to the legacy columns when the activity row is missing", () => {
    expect(appStreamActivity({ ...legacy, activity: undefined })).toStrictEqual({
      lastEventAt: 1000,
      eventCount: 5,
    });
  });
});

describe("turn-state query shapes", () => {
  it("relates the state and counts rows as leaves", () => {
    expect(queryRelations(withConversationState(builder.memberAgentConversation))).toStrictEqual([
      "memberAgentConversation.state",
    ]);
    expect(queryRelations(withPostCounts(builder.teamMessageBoardPost))).toStrictEqual([
      "teamMessageBoardPost.counts",
    ]);
    expect(queryRelations(withAppStreamActivity(builder.appStream))).toStrictEqual([
      "appStream.activity",
    ]);
  });

  it("filters running and failed conversations through one unflipped, non-scalar state join", () => {
    const stateJoin = {
      path: "memberAgentConversation>state",
      op: "EXISTS",
      flip: false,
      scalar: undefined,
    };

    expect(queryJoins(runningConversations(builder.memberAgentConversation))).toStrictEqual([
      { ...stateJoin, pins: [] },
    ]);
    expect(queryJoins(failedConversations(builder.memberAgentConversation))).toStrictEqual([
      { ...stateJoin, pins: ["hasError"] },
    ]);
  });

  it("filters app streams by recent events through one unflipped, non-scalar activity join", () => {
    expect(queryJoins(appStreamsWithEventsSince(builder.appStream, 1000))).toStrictEqual([
      { path: "appStream>activity", op: "EXISTS", flip: false, scalar: undefined, pins: [] },
    ]);
  });
});

interface SeedConversationOptions {
  readonly legacyRunning: boolean;
  readonly legacyFailed: boolean;
  readonly state?: { readonly running: boolean; readonly failed: boolean };
}

const seedConversation = Effect.fn("test.seedTurnStateConversation")(function* ({
  legacyRunning,
  legacyFailed,
  state,
}: SeedConversationOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      legacyOngoingStreamId: legacyRunning ? "stream-legacy" : null,
      legacyHasError: legacyFailed,
      ...(state !== undefined && {
        state: {
          create: {
            ongoingStreamId: state.running ? "stream-state" : null,
            hasError: state.failed,
          },
        },
      }),
    },
  });

  return id;
});

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  Array.sort(
    Array.map(rows, ({ id }) => id),
    Order.string,
  );

describe("running and failed filters", () => {
  it.effect("match the state row when it exists and the legacy columns when it is missing", () =>
    Effect.gen(function* () {
      const legacyRunning = yield* seedConversation({ legacyRunning: true, legacyFailed: false });
      const legacyFailed = yield* seedConversation({ legacyRunning: false, legacyFailed: true });
      const stateRunning = yield* seedConversation({
        legacyRunning: false,
        legacyFailed: false,
        state: { running: true, failed: false },
      });
      const stateFailed = yield* seedConversation({
        legacyRunning: false,
        legacyFailed: false,
        state: { running: false, failed: true },
      });
      const idle = yield* seedConversation({
        legacyRunning: false,
        legacyFailed: false,
        state: { running: false, failed: false },
      });
      const ids = [legacyRunning, legacyFailed, stateRunning, stateFailed, idle];
      const scoped = builder.memberAgentConversation.where("id", "IN", ids);

      const running = yield* runZQL(runningConversations(scoped));
      const failed = yield* runZQL(failedConversations(scoped));

      expect(sortedIds(running)).toStrictEqual(
        Array.sort([legacyRunning, stateRunning], Order.string),
      );
      expect(sortedIds(failed)).toStrictEqual(
        Array.sort([legacyFailed, stateFailed], Order.string),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

interface SeedAppStreamActivityOptions {
  readonly legacyLastEventAt: Date | null;
  readonly activityLastEventAt?: Date | null;
}

const seedAppStreamActivity = Effect.fn("test.seedAppStreamActivity")(function* ({
  legacyLastEventAt,
  activityLastEventAt,
}: SeedAppStreamActivityOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.appStream.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      name: "Deploys",
      legacyLastEventAt,
      ...(activityLastEventAt !== undefined && {
        activity: { create: { lastEventAt: activityLastEventAt } },
      }),
    },
  });

  return id;
});

describe("app stream event filter", () => {
  it.effect(
    "matches the activity row when it exists and the legacy column when it is missing",
    () =>
      Effect.gen(function* () {
        const since = new Date(Date.UTC(2026, 9, 16, 9, 0));
        const before = new Date(Date.UTC(2026, 9, 16, 8, 0));
        const after = new Date(Date.UTC(2026, 9, 16, 10, 0));

        const legacyRecent = yield* seedAppStreamActivity({ legacyLastEventAt: after });
        const legacyStale = yield* seedAppStreamActivity({ legacyLastEventAt: before });
        const activityRecent = yield* seedAppStreamActivity({
          legacyLastEventAt: before,
          activityLastEventAt: after,
        });
        const activityStale = yield* seedAppStreamActivity({
          legacyLastEventAt: before,
          activityLastEventAt: before,
        });
        const neverDelivered = yield* seedAppStreamActivity({
          legacyLastEventAt: null,
          activityLastEventAt: null,
        });
        const ids = [legacyRecent, legacyStale, activityRecent, activityStale, neverDelivered];

        const recent = yield* runZQL(
          appStreamsWithEventsSince(builder.appStream.where("id", "IN", ids), since.getTime()),
        );

        expect(sortedIds(recent)).toStrictEqual(
          Array.sort([legacyRecent, activityRecent], Order.string),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
