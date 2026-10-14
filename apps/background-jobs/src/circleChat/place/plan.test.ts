import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import type { PipelineRun } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { choosePipelines } from "#circleChat/place/pipelines";
import { movesOf, NO_TRACE, planDecisions, resumedRun, unsettledIds } from "#circleChat/place/plan";
import { BASE_MS, chatMessage, minutesAfter, placement } from "#circleChat/testFixtures";

const run = (overrides: Partial<PipelineRun>): PipelineRun => ({
  pipeline: "frontier",
  call: {
    provider: "openrouter",
    model: Option.some("openai/gpt-6.1-sol"),
    promptVersion: Option.none(),
    costUsd: Option.none(),
    latencyMs: 0,
    fallbackReason: Option.none(),
  },
  result: { placements: [], escalated: [] },
  newConversations: [],
  failedIds: [],
  trace: NO_TRACE,
  ...overrides,
});

describe("choosePipelines", () => {
  it("runs the frontier visibly with the cascade in shadow by default", () => {
    expect(choosePipelines({ primary: "frontier", shadow: "cascade" })).toEqual({
      primary: "frontier",
      shadow: "cascade",
    });
  });

  it("keeps a frontier shadow and never shadows a pipeline with itself", () => {
    expect(choosePipelines({ primary: "cascade", shadow: "frontier" })).toEqual({
      primary: "cascade",
      shadow: "frontier",
    });
    expect(choosePipelines({ primary: "cascade", shadow: "cascade" })).toMatchObject({
      shadow: "none",
    });
  });
});

describe("planDecisions", () => {
  it("sends new placements and real moves to apply, confirms firming labels and holds the rest", () => {
    const targets = [
      chatMessage({ id: "fresh", createdAt: minutesAfter(0) }),
      chatMessage({ id: "firming", createdAt: minutesAfter(0) }),
      chatMessage({ id: "wobbly", createdAt: minutesAfter(0) }),
    ];
    const labels = new Map<string, MessageLabel>([
      ["firming", { conversation: "post-a", confidence: 0.6, provisional: true }],
      ["wobbly", { conversation: "post-a", confidence: 0.6, provisional: true }],
    ]);
    const primary = run({
      result: {
        placements: [
          placement({ messageId: "fresh", conversation: "new:N1", confidence: 0.8 }),
          placement({ messageId: "firming", conversation: "post-a", confidence: 0.9 }),
          placement({ messageId: "wobbly", conversation: "post-b", confidence: 0.7 }),
          placement({ messageId: "stranger", conversation: "post-b", confidence: 0.99 }),
        ],
        escalated: [],
      },
    });
    const decisions = planDecisions({ run: primary, request: { targets, labels }, nowMs: BASE_MS });

    expect(Object.fromEntries(decisions)).toEqual({
      fresh: "place",
      firming: "confirm",
      wobbly: "hold",
    });
    expect(movesOf({ run: primary, decisions })).toEqual([
      { messageId: "fresh", conversation: "new:N1" },
    ]);
  });
});

describe("unsettledIds", () => {
  it("collects failed, escalated and unplaced targets", () => {
    const primary = run({
      result: {
        placements: [
          placement({ messageId: "sure", conversation: "post-a" }),
          placement({ messageId: "unsure", conversation: "post-a", provisional: true }),
        ],
        escalated: ["unsure"],
      },
      failedIds: ["broken"],
    });

    expect(
      unsettledIds({ run: primary, targetIds: ["sure", "unsure", "broken", "skipped"] }),
    ).toEqual(["unsure", "broken", "skipped"]);
  });
});

describe("resumedRun", () => {
  it("rebuilds the decisions a retry already logged, including new conversation hints", () => {
    const resumed = resumedRun({
      pipeline: "frontier",
      decisions: [
        {
          messageId: "m-1",
          chosen: Option.some("new:N1"),
          confidence: 0.8,
          provisional: false,
          titleHints: new Map([["new:N1", "Dark mode emails"]]),
        },
        {
          messageId: "m-2",
          chosen: Option.none(),
          confidence: 0,
          provisional: false,
          titleHints: new Map(),
        },
      ],
    });

    expect(resumed.result.placements).toEqual([
      placement({ messageId: "m-1", conversation: "new:N1", confidence: 0.8, source: "resumed" }),
    ]);
    expect(resumed.newConversations).toEqual([{ key: "N1", titleHint: "Dark mode emails" }]);
    expect(resumed.failedIds).toEqual(["m-2"]);
  });
});
