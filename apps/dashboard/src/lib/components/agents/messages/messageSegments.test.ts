import type { AllParts } from "$lib/components/agents/parts/types";
import { describe, expect, it } from "vitest";
import {
  dropDanglingChainSegment,
  getAssistantMessageSegments,
  isChainPart,
  withPendingChainSegment,
} from "$lib/components/agents/messages/messageSegments";

const parts = (...values: unknown[]) => values as AllParts[];

describe("getAssistantMessageSegments", () => {
  it("opens a chain on the step marker so the header exists before any activity", () => {
    const messageParts = parts({ type: "step-start", startedAt: 1000 });

    expect(getAssistantMessageSegments(messageParts)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        complete: false,
        parts: [],
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
  });

  it("leaves the chain empty for every memory tool, so memory never shows up in a transcript", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "tool-SearchMemories", state: "output-available", toolCallId: "search-1" },
      { type: "tool-Remember", state: "output-available", toolCallId: "remember-1" },
      { type: "tool-Forget", state: "output-available", toolCallId: "forget-1" },
      { type: "tool-ExploreRelations", state: "output-available", toolCallId: "relations-1" },
    );

    expect(getAssistantMessageSegments(messageParts)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        complete: false,
        parts: [],
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
    expect(dropDanglingChainSegment(getAssistantMessageSegments(messageParts))).toEqual([]);
  });

  it("keeps an attachment view in the chain", () => {
    const view = { type: "tool-ViewAsset", state: "input-available", toolCallId: "view-1" };
    const messageParts = parts({ type: "step-start", startedAt: 1000 }, view);

    expect(isChainPart(view as AllParts)).toBe(true);
    expect(getAssistantMessageSegments(messageParts)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        complete: false,
        parts: [{ part: view, partIndex: 1 }],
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
        type: "tool-SearchConnectorTools",
        state: "input-streaming",
        toolCallId: "search-1",
      },
    );
    const incoming = parts(...initial, {
      type: "tool-ConnectorWorkbench",
      state: "input-streaming",
      toolCallId: "workbench-1",
    });

    expect(getAssistantMessageSegments(initial)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        complete: false,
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

  it("shows repository cloning and coding work while hiding infrastructure calls", () => {
    const messageParts = parts(
      { type: "tool-ListRepositories", state: "output-available", toolCallId: "repos", output: {} },
      { type: "tool-OpenRepository", state: "output-available", toolCallId: "open", output: {} },
      {
        type: "tool-ReadFile",
        state: "output-available",
        toolCallId: "read",
        input: { path: "src/index.ts" },
        output: {},
      },
      {
        type: "tool-RunCommand",
        state: "input-available",
        toolCallId: "command",
        input: { command: "pnpm test" },
      },
      {
        type: "tool-CheckCommand",
        state: "output-available",
        toolCallId: "check",
        input: { commandId: "command-1" },
        output: {},
      },
    );

    expect(getAssistantMessageSegments(messageParts)).toMatchObject([
      { type: "chain", parts: [{ partIndex: 1 }, { partIndex: 2 }, { partIndex: 3 }] },
    ]);
  });

  it("renders each exact file change once when later tools return cumulative diffs", () => {
    const repeatedChange = {
      path: "src/index.ts",
      status: "modified",
      patch: "diff --git a/src/index.ts b/src/index.ts\n-old\n+new",
      binary: false,
      additions: 1,
      deletions: 1,
      beforeHash: "before",
      afterHash: "after",
    };
    const secondChange = {
      ...repeatedChange,
      path: "src/other.ts",
      patch: "diff --git a/src/other.ts b/src/other.ts\n-old\n+new",
    };
    const messageParts = parts(
      {
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit-1",
        output: { summary: "Edited files", changes: [repeatedChange] },
      },
      {
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit-2",
        output: { summary: "Edited files", changes: [repeatedChange, secondChange] },
      },
      {
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit-3",
        output: { summary: "Edited files", changes: [repeatedChange, secondChange] },
      },
    );

    const [segment] = getAssistantMessageSegments(messageParts);

    expect(segment?.type).toBe("chain");
    if (segment?.type !== "chain") return;

    expect(segment.parts).toHaveLength(2);
    expect(segment.parts[0]?.part).toMatchObject({
      output: { changes: [{ path: "src/index.ts" }] },
    });
    expect(segment.parts[1]?.part).toMatchObject({
      output: { changes: [{ path: "src/other.ts" }] },
    });
  });

  it("deduplicates the same edit when only Git patch metadata changes", () => {
    const change = {
      path: "src/index.ts",
      status: "modified",
      patch:
        "diff --git a/src/index.ts b/src/index.ts\nindex 1111111..2222222 100644\n--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1 @@\n-old\n+new",
      binary: false,
      additions: 1,
      deletions: 1,
    };
    const repeated = {
      ...change,
      patch: change.patch.replace("1111111..2222222", "3333333..4444444"),
    };
    const messageParts = parts(
      {
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit-1",
        output: { summary: "+1 -1", changes: [change] },
      },
      {
        type: "tool-GitDiff",
        state: "output-available",
        toolCallId: "diff-1",
        output: { summary: "+1 -1", changes: [repeated] },
      },
      {
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit-2",
        output: { summary: "+1 -1", changes: [repeated] },
      },
    );

    const [segment] = getAssistantMessageSegments(messageParts);

    expect(segment?.type).toBe("chain");
    if (segment?.type !== "chain") return;

    expect(segment.parts).toHaveLength(2);
    expect(segment.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
  });

  it("keeps the opening timestamp when later steps extend the same chain", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      { type: "step-start", startedAt: 4000 },
      { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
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
      { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
      { type: "text", state: "done", text: "Found it." },
      { type: "step-start" },
      { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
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
        type: "tool-SearchConnectorTools",
        state: "output-available",
        toolCallId: "search-1",
        input: { queries: [{ use_case: "find a calendar" }] },
        output: {},
      },
      { type: "text", state: "done", text: "I found one." },
      { type: "step-start" },
      {
        type: "tool-ConnectorWorkbench",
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

    expect(
      getAssistantMessageSegments(messageParts).map((segment) => ({
        type: segment.type,
        complete: segment.type === "chain" ? segment.complete : undefined,
      })),
    ).toEqual([
      { type: "chain", complete: true },
      { type: "update", complete: undefined },
      { type: "chain", complete: false },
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

describe("getAssistantMessageSegments reasoning rows", () => {
  const chainParts = (messageParts: AllParts[]) => {
    const [segment] = getAssistantMessageSegments(messageParts);

    return segment?.type === "chain" ? segment.parts : [];
  };

  it("folds adjacent headingless thoughts into one row keyed by the first", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      {
        type: "reasoning",
        state: "done",
        text: "First thought.",
        startedAt: 1000,
        finishedAt: 3000,
      },
      { type: "reasoning", state: "streaming", text: "Second thought.", startedAt: 3200 },
    );

    expect(chainParts(messageParts)).toEqual([
      {
        part: {
          type: "reasoning",
          state: "streaming",
          text: "First thought.\n\nSecond thought.",
          startedAt: 1000,
          finishedAt: undefined,
        },
        partIndex: 1,
      },
    ]);
  });

  it("keeps the finish time of the last thought once the row settles", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      {
        type: "reasoning",
        state: "done",
        text: "First thought.",
        startedAt: 1000,
        finishedAt: 3000,
      },
      { type: "reasoning", state: "done", text: "", startedAt: 3000, finishedAt: 3000 },
      {
        type: "reasoning",
        state: "done",
        text: "Third thought.",
        startedAt: 3200,
        finishedAt: 9000,
      },
    );

    expect(chainParts(messageParts)).toEqual([
      {
        part: {
          type: "reasoning",
          state: "done",
          text: "First thought.\n\nThird thought.",
          startedAt: 1000,
          finishedAt: 9000,
        },
        partIndex: 1,
      },
    ]);
  });

  it("lets an empty streaming tail join the previous thought", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      {
        type: "reasoning",
        state: "done",
        text: "First thought.",
        startedAt: 1000,
        finishedAt: 3000,
      },
      { type: "reasoning", state: "streaming", text: "", startedAt: 3200 },
    );

    expect(chainParts(messageParts)).toEqual([
      {
        part: {
          type: "reasoning",
          state: "streaming",
          text: "First thought.",
          startedAt: 1000,
          finishedAt: undefined,
        },
        partIndex: 1,
      },
    ]);
  });

  it("drops a settled thought that is only whitespace", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "\n" },
    );

    expect(chainParts(messageParts)).toEqual([]);
  });

  it("keeps Codex heading summaries as separate rows", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**\nFirst body." },
      { type: "reasoning", state: "done", text: "**Regrouping**\nSecond body." },
    );

    expect(chainParts(messageParts).map(({ partIndex }) => partIndex)).toEqual([1, 2]);
  });

  it("keeps the empty part Codex opens out of the summary before it", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**\n\nFirst body." },
      { type: "reasoning", state: "streaming", text: "", startedAt: 3200 },
    );

    expect(chainParts(messageParts).map(({ partIndex }) => partIndex)).toEqual([1, 2]);
  });

  it("starts a new row where a heading follows plain prose", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "First thought." },
      { type: "reasoning", state: "done", text: "**Planning**" },
    );

    expect(chainParts(messageParts).map(({ partIndex }) => partIndex)).toEqual([1, 2]);
  });

  it("keeps thoughts apart when a visible tool call sits between them", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "First thought." },
      {
        type: "tool-SetTodos",
        state: "output-available",
        toolCallId: "todos-1",
        input: { todos: [] },
      },
      { type: "reasoning", state: "done", text: "Second thought." },
    );

    expect(chainParts(messageParts).map(({ partIndex }) => partIndex)).toEqual([1, 2, 3]);
  });
});

describe("withPendingChainSegment", () => {
  it("keeps a working chain over the frame where the resumed stream empties the reply", () => {
    const placeholder = parts({ type: "step-start", startedAt: 1000 });
    const emptied = parts();
    const resumed = parts({ type: "step-start", startedAt: 4000 });

    const keys = [placeholder, emptied, resumed].map((messageParts) =>
      withPendingChainSegment(getAssistantMessageSegments(messageParts), 1000).map(
        ({ key, type }) => `${type}:${key}`,
      ),
    );

    expect(keys).toEqual([["chain:chain-0"], ["chain:chain-0"], ["chain:chain-0"]]);
  });

  it("anchors the stand-in chain to the turn start so the elapsed label keeps counting", () => {
    expect(withPendingChainSegment(getAssistantMessageSegments(parts()), 1000)).toEqual([
      {
        key: "chain-0",
        type: "chain",
        complete: false,
        parts: [],
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
      },
    ]);
  });

  it("leaves a reply that already has segments untouched", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      { type: "text", state: "done", text: "Straight to the answer." },
    );
    const segments = getAssistantMessageSegments(messageParts);

    expect(withPendingChainSegment(segments, 1000)).toBe(segments);
  });
});
