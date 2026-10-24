import { describe, expect, it } from "@effect/vitest";
import { createUlid } from "@reintersect/database/ulid";
import { homeSinceEvents } from "#queries/homeSince";

const SINCE = 1_760_000_000_000;

const OLD_PROMPT = createUlid(SINCE - 60_000);

const OLD_REPLY = createUlid(SINCE - 59_000);

const NEW_PROMPT = createUlid(SINCE + 1000);

const NEW_REPLY = createUlid(SINCE + 2000);

const LEGACY_IDLE = {
  legacyOngoingStreamId: null,
  legacyGenerationRequestedAt: null,
  legacyGenerationRequestedById: null,
  legacyHasError: false,
  legacyQueuePausedAt: null,
  legacyEventCount: 0,
  legacyMessageCount: 0,
  legacyTodos: null,
  legacyTodoListVersion: null,
  legacyTodoListCompletedAt: null,
};

const settledTurn = (id: string, hasError: boolean) => ({
  ...LEGACY_IDLE,
  state: {
    id,
    ongoingStreamId: null,
    generationRequestedAt: null,
    generationRequestedById: null,
    hasError,
    queuePausedAt: null,
    eventCount: 0,
    messageCount: 0,
    todos: null,
    todoListVersion: null,
    todoListCompletedAt: null,
    updatedAt: SINCE,
  },
});

describe("homeSinceEvents", () => {
  it("keeps the newest change per conversation and drops what came before the visit", () => {
    const events = homeSinceEvents({
      since: SINCE,
      statusChanges: [
        {
          id: "change-new",
          postId: "post-1",
          toPhase: "decided",
          createdAt: SINCE + 3000,
          actorMember: { user: { firstName: "Ada" } },
          card: { titleText: "Rate limits", engaged: true },
          team: { id: "c-1", name: "Backend" },
        },
        {
          id: "change-old",
          postId: "post-1",
          toPhase: "agreed",
          createdAt: SINCE + 2000,
          card: { titleText: "Rate limits", engaged: true },
        },
        { id: "change-stale", postId: "post-2", toPhase: "doing", createdAt: SINCE - 500 },
      ],
      agentRuns: [
        {
          id: "chat-1",
          ...settledTurn("chat-1", true),
          title: "Plan",
          conversationType: "claudeCode",
          lastRespondedAt: SINCE + 2500,
        },
      ],
    });

    expect(events).toMatchObject([
      { _tag: "decided", id: "change-new", actorName: "Ada", circleName: "Backend" },
      {
        _tag: "agentRun",
        id: "chat-1",
        outcome: "failed",
        outcomeLine: null,
        agentKind: "claudeCode",
      },
    ]);
    expect(events[0]).toMatchObject({ participantIds: [], messageCount: 0, messageIds: [] });
  });

  it("drops a conversation that only moved back to Discussing before anyone engaged", () => {
    const events = homeSinceEvents({
      since: SINCE,
      agentRuns: [],
      statusChanges: [
        {
          id: "change-fresh",
          postId: "post-fresh",
          toPhase: "discussing",
          createdAt: SINCE + 3000,
          card: { titleText: "Flaky checkout test", engaged: false },
        },
        {
          id: "change-fresh-quiet",
          postId: "post-fresh",
          toPhase: "quiet",
          createdAt: SINCE + 1000,
          card: { titleText: "Flaky checkout test", engaged: false },
        },
        {
          id: "change-engaged",
          postId: "post-engaged",
          toPhase: "discussing",
          createdAt: SINCE + 2000,
          card: { titleText: "Rate limits", engaged: true },
        },
      ],
    });

    expect(events.map(({ id }) => id)).toStrictEqual(["change-engaged"]);
  });

  it("never tells anyone a conversation went quiet", () => {
    const events = homeSinceEvents({
      since: SINCE,
      agentRuns: [],
      statusChanges: [
        {
          id: "change-quiet",
          postId: "post-launch",
          toPhase: "quiet",
          createdAt: SINCE + 2000,
          card: { titleText: "Launch plan", engaged: true },
        },
        {
          id: "change-done",
          postId: "post-pricing",
          toPhase: "done",
          createdAt: SINCE + 1000,
          card: { titleText: "Pricing page", engaged: true },
        },
      ],
    });

    expect(events.map(({ id }) => id)).toStrictEqual(["change-done"]);
  });

  it("fills a status line's people and messages from what was said since the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      agentRuns: [],
      statusChanges: [
        {
          id: "change-1",
          postId: "post-1",
          toPhase: "decided",
          createdAt: SINCE + 9000,
          actorMemberId: "kai",
          card: {
            titleText: "Rate limits",
            engaged: true,
            post: {
              comments: [
                { id: "m-3", createdAt: SINCE + 3000, author: { memberId: "theo" } },
                { id: "m-1", createdAt: SINCE + 1000, author: { memberId: "ada" } },
                { id: "m-2", createdAt: SINCE + 2000, author: { memberId: null } },
                { id: "m-0", createdAt: SINCE - 1000, author: { memberId: "old" } },
              ],
            },
          },
        },
      ],
    });

    expect(event).toMatchObject({
      participantIds: ["kai", "theo", "ada"],
      messageCount: 3,
      messageIds: ["m-1", "m-2", "m-3"],
      agentKind: null,
    });
  });

  it("fills an agent line from the chat's messages since the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      statusChanges: [],
      agentRuns: [
        {
          id: "chat-1",
          ...settledTurn("chat-1", false),
          memberId: "owner",
          conversationType: "codex",
          lastRespondedAt: SINCE + 5000,
          events: [
            { id: NEW_REPLY },
            { id: NEW_PROMPT, userMessage: { authorId: "theo" } },
            { id: OLD_REPLY },
            { id: OLD_PROMPT, userMessage: { authorId: "ada" } },
          ],
        },
      ],
    });

    expect(event).toMatchObject({
      agentKind: "codex",
      participantIds: ["theo"],
      messageCount: 2,
      messageIds: [NEW_PROMPT, NEW_REPLY],
    });
  });

  it("falls back to the last exchange and the owner when the run started before the visit", () => {
    const [event] = homeSinceEvents({
      since: SINCE,
      statusChanges: [],
      agentRuns: [
        {
          id: "chat-1",
          ...settledTurn("chat-1", false),
          memberId: "owner",
          conversationType: "reintersect",
          lastRespondedAt: SINCE + 5000,
          events: [{ id: OLD_REPLY }, { id: createUlid(SINCE - 58_000) }],
        },
      ],
    });

    expect(event).toMatchObject({ participantIds: ["owner"], messageCount: 2 });
  });

  it("reads a run's outcome from its state row ahead of the legacy columns", () => {
    const events = homeSinceEvents({
      since: SINCE,
      statusChanges: [],
      agentRuns: [
        {
          id: "chat-settled",
          ...settledTurn("chat-settled", false),
          legacyHasError: true,
          conversationType: "codex",
          lastRespondedAt: SINCE + 3000,
        },
        {
          id: "chat-legacy",
          ...LEGACY_IDLE,
          legacyHasError: true,
          state: undefined,
          conversationType: "codex",
          lastRespondedAt: SINCE + 2000,
        },
      ],
    });

    expect(events).toMatchObject([
      { _tag: "agentRun", id: "chat-settled", outcome: "finished" },
      { _tag: "agentRun", id: "chat-legacy", outcome: "failed" },
    ]);
  });
});
