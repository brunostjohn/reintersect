import { describe, expect, it } from "vitest";
import {
  type AppStreamActivityRow,
  adjustPostCountsSql,
  appStreamActivity,
  type ConversationTurnStateRow,
  conversationTurnState,
  ensureAppStreamActivitySql,
  ensureConversationStateSql,
  ensurePostCountsSql,
  type PostCountsRow,
  postCounts,
  recordAppStreamEventSql,
} from "#turnState/prisma";

const REQUESTED_AT = new Date(Date.UTC(2026, 9, 16, 9, 0));

const PAUSED_AT = new Date(Date.UTC(2026, 9, 16, 9, 5));

const LEGACY_CONVERSATION = {
  legacyOngoingStreamId: "stream-legacy",
  legacyGenerationRequestedAt: REQUESTED_AT,
  legacyGenerationRequestedById: "member-legacy",
  legacyHasError: true,
  legacyQueuePausedAt: PAUSED_AT,
  legacyEventCount: 7,
  legacyMessageCount: 5,
  legacyTodos: null,
  legacyTodoListVersion: "v-legacy",
  legacyTodoListCompletedAt: null,
} satisfies Omit<ConversationTurnStateRow, "state">;

const STATE = {
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount: 12,
  messageCount: 9,
  todos: null,
  todoListVersion: "v-state",
  todoListCompletedAt: null,
} satisfies NonNullable<ConversationTurnStateRow["state"]>;

const POST_UPDATED_AT = new Date(Date.UTC(2026, 9, 16, 10, 0));

const COUNTS_UPDATED_AT = new Date(Date.UTC(2026, 9, 16, 11, 0));

const LEGACY_LAST_EVENT_AT = new Date(Date.UTC(2026, 9, 16, 12, 0));

const ACTIVITY_LAST_EVENT_AT = new Date(Date.UTC(2026, 9, 16, 13, 0));

describe("conversationTurnState", () => {
  it("reads the state row when it exists", () => {
    expect(conversationTurnState({ ...LEGACY_CONVERSATION, state: STATE })).toStrictEqual(STATE);
  });

  it("falls back to the legacy columns under their plain names when the state row is missing", () => {
    expect(conversationTurnState({ ...LEGACY_CONVERSATION, state: null })).toStrictEqual({
      ongoingStreamId: "stream-legacy",
      generationRequestedAt: REQUESTED_AT,
      generationRequestedById: "member-legacy",
      hasError: true,
      queuePausedAt: PAUSED_AT,
      eventCount: 7,
      messageCount: 5,
      todos: null,
      todoListVersion: "v-legacy",
      todoListCompletedAt: null,
    });
  });
});

describe("postCounts", () => {
  const legacy = {
    legacyCommentCount: 3,
    legacyEventCount: 4,
    legacyAppEventCount: 2,
    lastAppActivityAt: LEGACY_LAST_EVENT_AT,
    updatedAt: POST_UPDATED_AT,
  } satisfies Omit<PostCountsRow, "counts">;

  it("reads the counts row when it exists", () => {
    const counts = {
      commentCount: 8,
      eventCount: 10,
      appEventCount: 6,
      lastAppEventAt: ACTIVITY_LAST_EVENT_AT,
      updatedAt: COUNTS_UPDATED_AT,
    };

    expect(postCounts({ ...legacy, counts })).toStrictEqual(counts);
  });

  it("falls back to the legacy counters, app activity time and the post's updatedAt when the counts row is missing", () => {
    expect(postCounts({ ...legacy, counts: null })).toStrictEqual({
      commentCount: 3,
      eventCount: 4,
      appEventCount: 2,
      lastAppEventAt: LEGACY_LAST_EVENT_AT,
      updatedAt: POST_UPDATED_AT,
    });
  });
});

describe("appStreamActivity", () => {
  const legacy = {
    legacyLastEventAt: LEGACY_LAST_EVENT_AT,
    legacyEventCount: 5,
  } satisfies Omit<AppStreamActivityRow, "activity">;

  it("reads the activity row when it exists", () => {
    const activity = { lastEventAt: ACTIVITY_LAST_EVENT_AT, eventCount: 9 };

    expect(appStreamActivity({ ...legacy, activity })).toStrictEqual(activity);
  });

  it("falls back to the legacy columns when the activity row is missing", () => {
    expect(appStreamActivity({ ...legacy, activity: null })).toStrictEqual({
      lastEventAt: LEGACY_LAST_EVENT_AT,
      eventCount: 5,
    });
  });

  it("keeps a never-delivered stream without a last event", () => {
    expect(
      appStreamActivity({ legacyLastEventAt: null, legacyEventCount: 0, activity: null }),
    ).toStrictEqual({ lastEventAt: null, eventCount: 0 });
  });
});

describe("ensure statements", () => {
  it("binds the conversation ids as one text array and locks parents without a state row", () => {
    const statement = ensureConversationStateSql(["b", "a"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["b", "a"]]);
    expect(statement.text).toContain("ANY($1::text[])");
    expect(statement.text).toContain("FOR NO KEY UPDATE");
    expect(statement.text).toContain('ON CONFLICT ("id") DO NOTHING');
  });

  it("binds the post ids as one text array", () => {
    const statement = ensurePostCountsSql(["post-1"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["post-1"]]);
    expect(statement.text).toContain('INSERT INTO "TeamMessageBoardPostCounts"');
    expect(statement.text).toContain('post."appEventCount"');
    expect(statement.text).toContain('post."lastAppActivityAt"');
  });

  it("binds the app stream ids as one text array and copies the legacy activity columns", () => {
    const statement = ensureAppStreamActivitySql(["stream-1"]);

    expect(statement.text).toContain("FROM locked\n");
    expect(statement.text).not.toContain("JOIN locked");
    expect(statement.values).toStrictEqual([["stream-1"]]);
    expect(statement.text).toContain('INSERT INTO "AppStreamActivity"');
    expect(statement.text).toContain('stream."lastEventAt", stream."eventCount"');
    expect(statement.text).toContain("FOR NO KEY UPDATE");
    expect(statement.text).toContain('ON CONFLICT ("id") DO NOTHING');
  });
});

describe("counter statements", () => {
  it("leaves the app event count unchanged unless a delta is given", () => {
    const statement = adjustPostCountsSql({ postId: "post-1", commentDelta: 1, eventDelta: 1 });

    expect(statement.values).toStrictEqual([1, 1, 0, null, "post-1"]);
  });

  it("never moves the counts stamp backwards", () => {
    const statement = adjustPostCountsSql({
      postId: "post-1",
      commentDelta: 1,
      eventDelta: 1,
      activityAt: ACTIVITY_LAST_EVENT_AT,
    });

    expect(statement.values).toStrictEqual([1, 1, 0, ACTIVITY_LAST_EVENT_AT, "post-1"]);
    expect(statement.text).toMatch(/"updatedAt" = GREATEST\(\s*"updatedAt",/);
    expect(statement.text).not.toContain("lastAppEventAt");
  });

  it("stamps the last app event monotonically only when an app event is counted", () => {
    const statement = adjustPostCountsSql({
      postId: "post-1",
      commentDelta: 1,
      eventDelta: 1,
      appEventDelta: 1,
      activityAt: ACTIVITY_LAST_EVENT_AT,
    });
    const removal = adjustPostCountsSql({
      postId: "post-1",
      commentDelta: -1,
      eventDelta: -1,
      appEventDelta: -1,
    });

    expect(statement.values).toStrictEqual([
      1,
      1,
      1,
      ACTIVITY_LAST_EVENT_AT,
      ACTIVITY_LAST_EVENT_AT,
      "post-1",
    ]);
    expect(statement.text).toMatch(/"lastAppEventAt" = GREATEST\("lastAppEventAt",/);
    expect(removal.text).not.toContain("lastAppEventAt");
  });

  it("records an app stream event monotonically and counts one event by default", () => {
    const statement = recordAppStreamEventSql({
      appStreamId: "stream-1",
      at: ACTIVITY_LAST_EVENT_AT,
    });

    expect(statement.values).toStrictEqual([1, ACTIVITY_LAST_EVENT_AT, "stream-1"]);
    expect(statement.text).toContain('GREATEST("lastEventAt", $2::timestamp(3))');
  });

  it("moves the clock without counting an event when the delta is zero", () => {
    const statement = recordAppStreamEventSql({
      appStreamId: "stream-1",
      at: ACTIVITY_LAST_EVENT_AT,
      eventDelta: 0,
    });

    expect(statement.values).toStrictEqual([0, ACTIVITY_LAST_EVENT_AT, "stream-1"]);
  });
});
