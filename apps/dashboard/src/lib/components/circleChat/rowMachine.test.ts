import type { MessageSource, RunSource } from "./rowSources";
import { describe, expect, it } from "vitest";
import { memberIdOf, memberRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import { messageRun, proactiveMessage, relatedConversation } from "./rowMachine";

const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const run = (overrides: Partial<RunSource> = {}): RunSource => ({
  id: "run-1",
  purpose: "execute",
  title: "Rotate the webhook secret",
  memberId: memberIdOf("kai"),
  createdAt: AT,
  lastRespondedAt: AT + 60_000,
  ...turnStateFixture({ id: "run-1" }),
  member: memberRow({ id: "kai", name: "Kai Brennan", kind: "member" }),
  ...overrides,
});

const message = (
  runs: ReadonlyArray<RunSource>,
): Pick<MessageSource, "continuedInConversations" | "postId"> => ({
  continuedInConversations: runs,
  postId: "post-webhook",
});

describe("proactiveMessage", () => {
  it("links the decision in its own circle and leaves the related card to its own read", () => {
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
      CONTEXT,
    );

    expect(proactive.decision?.href).toBe(
      "/circles/launch/conversation/post-queue#decision-decision-1",
    );
    expect(proactive.related).toBeNull();
  });
});

describe("relatedConversation", () => {
  it("links the related card in its own circle", () => {
    expect(
      relatedConversation(
        {
          id: "post-soc2",
          titleText: "SOC 2 evidence",
          team: { slug: "leadership", name: "Leadership", emoji: "🧭" },
        },
        CONTEXT,
      ),
    ).toStrictEqual({
      postId: "post-soc2",
      title: "SOC 2 evidence",
      circleName: "Leadership",
      circleEmoji: "🧭",
      href: "/circles/leadership/conversation/post-soc2",
    });
  });

  it("falls back to this circle when the related circle isn't loaded", () => {
    expect(relatedConversation({ id: "post-x", titleText: "X" }, CONTEXT)).toMatchObject({
      circleName: null,
      href: "/circles/launch/conversation/post-x",
    });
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
    expect(
      messageRun(
        message([run(turnStateFixture({ id: "run-1", ongoingStreamId: "s-1" }))]),
        CONTEXT,
      ),
    ).toMatchObject({
      state: "running",
      finishedAt: null,
    });
    expect(
      messageRun(message([run(turnStateFixture({ id: "run-1", hasError: true }))]), CONTEXT),
    ).toMatchObject({
      state: "failed",
    });
    expect(messageRun(message([]), CONTEXT)).toBeNull();
  });

  it("reads a run with no state row from its legacy columns", () => {
    expect(
      messageRun(
        message([run({ state: null, legacyGenerationRequestedAt: AT, legacyHasError: false })]),
        CONTEXT,
      ),
    ).toMatchObject({ state: "running" });
  });
});
