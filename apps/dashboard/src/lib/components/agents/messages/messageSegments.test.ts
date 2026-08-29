import type { AllParts } from "$lib/components/agents/parts/types";
import { describe, expect, it } from "vitest";
import {
  dropDanglingChainSegment,
  getAssistantMessageSegments,
} from "$lib/components/agents/messages/messageSegments";

const parts = (...values: unknown[]) => values as AllParts[];

describe("getAssistantMessageSegments", () => {
  it("opens a chain on the step marker so the header exists before any activity", () => {
    const messageParts = parts({ type: "step-start", startedAt: 1000 });

    expect(getAssistantMessageSegments(messageParts)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        parts: [],
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
  });

  it("groups contiguous activity and preserves the opening index as its key", () => {
    const initial = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "streaming", text: "**Planning**" },
      { type: "text", state: "streaming", text: "   " },
      {
        type: "tool-COMPOSIO_SEARCH_TOOLS",
        state: "input-streaming",
        toolCallId: "search-1",
      },
    );
    const incoming = parts(...initial, {
      type: "tool-COMPOSIO_REMOTE_WORKBENCH",
      state: "input-streaming",
      toolCallId: "workbench-1",
    });

    expect(getAssistantMessageSegments(initial)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        parts: [
          { part: initial[1], partIndex: 1 },
          { part: initial[3], partIndex: 3 },
        ],
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
    expect(getAssistantMessageSegments(incoming)[0]).toMatchObject({
      key: "chain-0",
      parts: [{ partIndex: 1 }, { partIndex: 3 }, { partIndex: 4 }],
    });
  });

  it("keeps the opening timestamp when later steps extend the same chain", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "step-start", startedAt: 4000 },
      { type: "tool-COMPOSIO_SEARCH_TOOLS", state: "input-streaming", toolCallId: "search-1" },
    );

    expect(getAssistantMessageSegments(messageParts)).toMatchObject([
      { key: "chain-0", startedAt: 1000, firstStepIndex: 0, lastStepIndex: 1 },
    ]);
  });

  it("maps each chain onto the model steps it spans", () => {
    const messageParts = parts(
      { type: "step-start" },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "step-start" },
      { type: "tool-COMPOSIO_SEARCH_TOOLS", state: "input-streaming", toolCallId: "search-1" },
      { type: "text", state: "done", text: "Found it." },
      { type: "step-start" },
      { type: "tool-COMPOSIO_REMOTE_WORKBENCH", state: "input-streaming", toolCallId: "wb-1" },
    );

    expect(
      getAssistantMessageSegments(messageParts).map((segment) =>
        segment.type === "chain" ? [segment.firstStepIndex, segment.lastStepIndex] : segment.type,
      ),
    ).toEqual([[0, 1], "text", [2, 2]]);
  });

  it("leaves an empty chain ahead of text so a plain answer still reports its duration", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "text", state: "done", text: "Straight to the answer." },
    );

    expect(getAssistantMessageSegments(messageParts)).toMatchObject([
      { key: "chain-0", type: "chain", parts: [], startedAt: 1000 },
      { key: "text-1", type: "text" },
    ]);
  });

  it("drops a reasoning part the renderer would not draw, so it can never be the last row", () => {
    const messageParts = parts(
      { type: "step-start" },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "reasoning", state: "done", text: "" },
    );

    expect(getAssistantMessageSegments(messageParts)).toMatchObject([
      { type: "chain", parts: [{ partIndex: 1 }] },
    ]);
  });

  it("surfaces an agent error as its own segment rather than dropping it", () => {
    const messageParts = parts(
      { type: "step-start" },
      { type: "text", state: "done", text: "Working on it." },
      {
        type: "data-agentError",
        id: "agent-error",
        data: { kind: "provider-overloaded", phase: "failed", retryable: true },
      },
    );

    expect(getAssistantMessageSegments(messageParts).map((segment) => segment.type)).toEqual([
      "chain",
      "text",
      "error",
    ]);
  });

  it("keeps an error out of the chain it follows, so it is not collapsed away", () => {
    const messageParts = parts(
      { type: "reasoning", state: "done", text: "**Planning**" },
      {
        type: "data-agentError",
        id: "agent-error",
        data: { kind: "provider-usage-limit", phase: "failed", retryable: false },
      },
    );

    expect(getAssistantMessageSegments(messageParts).map((segment) => segment.type)).toEqual([
      "chain",
      "error",
    ]);
  });

  it("attributes activity that arrives before any step marker to the first step", () => {
    const messageParts = parts({ type: "reasoning", state: "done", text: "**Planning**" });

    expect(getAssistantMessageSegments(messageParts)[0]).toMatchObject({
      firstStepIndex: 0,
      lastStepIndex: 0,
    });
  });

  it("ends a chain at visible text and starts the next step in a new chain", () => {
    const messageParts = parts(
      {
        type: "tool-COMPOSIO_SEARCH_TOOLS",
        state: "output-available",
        toolCallId: "search-1",
        input: { queries: [{ use_case: "find a calendar" }] },
        output: {},
      },
      { type: "text", state: "done", text: "I found one." },
      { type: "step-start" },
      {
        type: "tool-COMPOSIO_REMOTE_WORKBENCH",
        state: "input-streaming",
        toolCallId: "workbench-1",
      },
    );

    expect(
      getAssistantMessageSegments(messageParts).map(({ key, type }) => ({ key, type })),
    ).toEqual([
      { key: "chain-0", type: "chain" },
      { key: "text-1", type: "text" },
      { key: "chain-2", type: "chain" },
    ]);
  });
});

describe("dropDanglingChainSegment", () => {
  it("removes a trailing empty chain so an abandoned placeholder renders nothing", () => {
    const messageParts = parts({ type: "step-start", startedAt: 1000 });

    expect(dropDanglingChainSegment(getAssistantMessageSegments(messageParts))).toEqual([]);
  });

  it("breaks the reasoning chain where the agent speaks mid-turn", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      {
        type: "tool-ReportProgress",
        state: "output-available",
        toolCallId: "up-1",
        input: { update: "Linear has no Platform team." },
        output: { acknowledged: true },
      },
      { type: "reasoning", state: "done", text: "**Regrouping**" },
    );

    expect(getAssistantMessageSegments(messageParts).map(({ type }) => type)).toEqual([
      "chain",
      "update",
      "chain",
    ]);
  });

  it("ignores an update that has no words yet", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "tool-ReportProgress", state: "input-streaming", toolCallId: "up-1", input: {} },
      { type: "reasoning", state: "done", text: "**Still planning**" },
    );

    expect(getAssistantMessageSegments(messageParts).map(({ type }) => type)).toEqual(["chain"]);
  });

  it("closes the turn with the outcome under the written reply", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "text", state: "done", text: "Here is what I did." },
      {
        type: "tool-TaskComplete",
        state: "output-available",
        toolCallId: "done-1",
        input: { summary: "Filed three Linear issues." },
        output: { acknowledged: true },
      },
    );

    expect(getAssistantMessageSegments(messageParts).map(({ type }) => type)).toEqual([
      "chain",
      "text",
      "outcome",
    ]);
  });

  it("keeps an empty chain that precedes an answer", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "text", state: "done", text: "Straight to the answer." },
    );

    expect(
      dropDanglingChainSegment(getAssistantMessageSegments(messageParts)).map(({ type }) => type),
    ).toEqual(["chain", "text"]);
  });

  it("keeps a trailing chain that has activity in it", () => {
    const messageParts = parts(
      { type: "step-start" },
      { type: "reasoning", state: "done", text: "**Planning**" },
    );

    expect(dropDanglingChainSegment(getAssistantMessageSegments(messageParts))).toHaveLength(1);
  });
});
