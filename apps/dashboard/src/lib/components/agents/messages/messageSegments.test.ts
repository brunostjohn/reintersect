import type { AllParts, ChainPart } from "$lib/components/agents/parts/types";
import { projectItemPreview } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import {
  isChainPart,
  isErrorPart,
  trimToPreviewChanges,
} from "$lib/components/agents/messages/messageSegments";

const part = (value: unknown) => value as AllParts;

describe("isChainPart", () => {
  it("keeps every memory tool out of the chain, so memory never shows up in a transcript", () => {
    const memoryTools = ["SearchMemories", "Remember", "Forget", "ExploreRelations"].map((name) =>
      part({ type: `tool-${name}`, state: "output-available", toolCallId: `${name}-1` }),
    );

    expect(memoryTools.filter(isChainPart)).toEqual([]);
  });

  it("keeps an attachment view in the chain", () => {
    expect(
      isChainPart(part({ type: "tool-ViewAsset", state: "input-available", toolCallId: "view-1" })),
    ).toBe(true);
  });

  it("shows repository cloning and coding work while hiding infrastructure calls", () => {
    const shown = (type: string) =>
      isChainPart(part({ type, state: "output-available", toolCallId: type, output: {} }));

    expect(shown("tool-ListRepositories")).toBe(false);
    expect(shown("tool-OpenRepository")).toBe(true);
    expect(shown("tool-ReadFile")).toBe(true);
    expect(shown("tool-RunCommand")).toBe(true);
    expect(shown("tool-CheckCommand")).toBe(false);
  });

  it("drops a settled thought with no words but keeps a streaming one", () => {
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "" }))).toBe(false);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "\n" }))).toBe(false);
    expect(isChainPart(part({ type: "reasoning", state: "streaming", text: "" }))).toBe(true);
    expect(isChainPart(part({ type: "reasoning", state: "done", text: "First thought." }))).toBe(
      true,
    );
  });

  it("leaves visible text and agent errors out of the chain", () => {
    const text = part({ type: "text", state: "done", text: "Found it." });
    const error = part({
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "provider-overloaded", phase: "failed", retryable: true },
    });

    expect(isChainPart(text)).toBe(false);
    expect(isChainPart(error)).toBe(false);
    expect(isErrorPart(error)).toBe(true);
  });
});

describe("trimToPreviewChanges", () => {
  const change = {
    path: "src/index.ts",
    status: "modified",
    patch: "diff --git a/src/index.ts b/src/index.ts\n@@ -1 +1 @@\n-old\n+new",
    binary: false,
    additions: 1,
    deletions: 1,
    afterHash: "after",
  };
  const other = { ...change, path: "src/other.ts", afterHash: "other" };
  const edit = (changes: unknown[]) =>
    ({
      type: "tool-EditFile",
      state: "output-available",
      toolCallId: "edit-2",
      output: { summary: "Edited files", changes },
    }) as unknown as ChainPart;
  const previewOf = (livePart: ChainPart, displayPart?: ChainPart) =>
    projectItemPreview({
      partIndex: 5,
      stepIndex: 0,
      segmentAnchor: 0,
      hidden: false,
      part: livePart,
      ...(displayPart === undefined ? {} : { displayPart }),
    });

  it("drops the changes the fold already showed earlier in the turn", () => {
    const live = edit([change, other]);

    expect(trimToPreviewChanges(live, previewOf(live, edit([other])))).toMatchObject({
      output: { changes: [{ path: "src/other.ts" }] },
    });
  });

  it("returns the same part when the fold kept every change", () => {
    const live = edit([change, other]);

    expect(trimToPreviewChanges(live, previewOf(live))).toBe(live);
  });

  it("leaves parts that change no files alone", () => {
    const todos = part({
      type: "tool-SetTodos",
      state: "output-available",
      toolCallId: "todos-1",
      input: { todos: [] },
    }) as ChainPart;

    expect(trimToPreviewChanges(todos, previewOf(todos))).toBe(todos);
  });
});
