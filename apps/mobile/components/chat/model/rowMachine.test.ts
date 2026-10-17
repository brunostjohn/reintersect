/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ConversationStateRow } from "@reintersect/zero/helpers";
import type { MessageSource, RunSource } from "./rowSources";
import { memberIdOf, memberRow } from "./chatRowFixtures";
import { messageRun, proactiveMessage } from "./rowMachine";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/zero/helpers", () => jest.requireActual("./jestMocks").zeroHelpersMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("./jestMocks").tiptapValidatorsMock(),
);

const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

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

const settledState = (turn: Partial<ConversationStateRow>): ConversationStateRow => ({
  id: "run-1",
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount: 4,
  messageCount: 2,
  todos: null,
  todoListVersion: null,
  todoListCompletedAt: null,
  updatedAt: AT + 60_000,
  ...turn,
});

const run = (
  overrides: Partial<RunSource> = {},
  turn: Partial<ConversationStateRow> = {},
): RunSource => ({
  id: "run-1",
  purpose: "execute",
  title: "Rotate the webhook secret",
  memberId: memberIdOf("kai"),
  createdAt: AT,
  lastRespondedAt: AT + 60_000,
  member: memberRow({ id: "kai", name: "Kai Brennan", kind: "member" }),
  ...LEGACY_IDLE,
  state: settledState(turn),
  ...overrides,
});

const message = (
  runs: ReadonlyArray<RunSource>,
): Pick<MessageSource, "continuedInConversations" | "postId"> => ({
  continuedInConversations: runs,
  postId: "post-webhook",
});

describe("proactiveMessage", () => {
  it("links the decision and the related conversation in its own circle", () => {
    const proactive = proactiveMessage(
      {
        id: "proactive-1",
        kind: "same_topic",
        citations: ["m-1"],
        dismissedAt: null,
        feedback: null,
        relatedPostId: "post-soc2",
        decision: { id: "decision-1", titleText: "Use BullMQ", postId: "post-queue" },
      },
      {
        ...CONTEXT,
        related: {
          id: "post-soc2",
          titleText: "SOC 2 evidence",
          team: { slug: "leadership", name: "Leadership", emoji: "🧭" },
        },
      },
    );

    expect(proactive.decision?.href).toBe(
      "/circles/launch/conversation/post-queue#decision-decision-1",
    );
    expect(proactive.related).toStrictEqual({
      postId: "post-soc2",
      title: "SOC 2 evidence",
      circleName: "Leadership",
      circleEmoji: "🧭",
      href: "/circles/leadership/conversation/post-soc2",
    });
  });

  it("falls back to this circle when the related circle isn't loaded", () => {
    const proactive = proactiveMessage(
      {
        id: "proactive-2",
        kind: "same_topic",
        citations: [],
        dismissedAt: null,
        feedback: null,
        relatedPostId: "post-x",
      },
      { ...CONTEXT, related: { id: "post-x", titleText: "X" } },
    );

    expect(proactive.related).toMatchObject({
      circleName: null,
      href: "/circles/launch/conversation/post-x",
    });
  });

  it("has no related conversation until its card is read or when the viewer can't see it", () => {
    const proactive = proactiveMessage(
      {
        id: "proactive-3",
        kind: "same_topic",
        citations: [],
        dismissedAt: null,
        feedback: null,
        relatedPostId: "post-hidden",
      },
      { ...CONTEXT, related: undefined },
    );

    expect(proactive.related).toBeNull();
  });
});

describe("messageRun", () => {
  it("cards the execute run a message started and ignores other purposes", () => {
    const card = messageRun(message([run({ id: "chat-1", purpose: "chat" }), run()]), CONTEXT);

    expect(card).toMatchObject({
      runId: "run-1",
      conversationId: "post-webhook",
      state: "succeeded",
      startedBy: { shortName: "Kai" },
      href: "/agents/run-1",
    });
  });

  it("reads running and failed runs and has no card without a run", () => {
    expect(messageRun(message([run({}, { ongoingStreamId: "s-1" })]), CONTEXT)).toMatchObject({
      state: "running",
      finishedAt: null,
    });
    expect(messageRun(message([run({}, { hasError: true })]), CONTEXT)).toMatchObject({
      state: "failed",
    });
    expect(messageRun(message([]), CONTEXT)).toBeNull();
  });

  it("reads the turn state row over the frozen legacy columns", () => {
    const legacyRunning = run({ legacyOngoingStreamId: "s-old", legacyHasError: true });

    expect(messageRun(message([legacyRunning]), CONTEXT)).toMatchObject({ state: "succeeded" });
  });

  it("falls back to the legacy columns before the run has a state row", () => {
    const requested = run({ state: null, legacyGenerationRequestedAt: AT });
    const failed = run({ state: undefined, legacyHasError: true });

    expect(messageRun(message([requested]), CONTEXT)).toMatchObject({ state: "running" });
    expect(messageRun(message([failed]), CONTEXT)).toMatchObject({ state: "failed" });
  });
});
