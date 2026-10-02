import type { AllParts } from "$lib/components/agents/parts/types";
import type { TaskPartChunk } from "./types.ts";
import { HARNESS_CODEX_TURN_PARTS } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import { mergeTaskParts, subagentTranscriptSegments } from "./subagentTranscript";

const part = (value: Record<string, unknown>) => value as unknown as AllParts;

const chunk = (cursor: number, parts: ReadonlyArray<Record<string, unknown>>): TaskPartChunk => ({
  cursor,
  parts: parts.map(part),
});

const READ_CALL = {
  type: "tool-read",
  toolCallId: "toolu_read",
  state: "input-available",
  input: { file_path: "/reintersect/sandbox/src/billing.ts" },
};

const READ_RESULT = {
  ...READ_CALL,
  state: "output-available",
  output: { type: "text", file: { filePath: "/reintersect/sandbox/src/billing.ts", content: "" } },
};

describe("mergeTaskParts", () => {
  it("keeps parts in order and lets a later tool part replace the earlier one in place", () => {
    const merged = mergeTaskParts([
      chunk(1, [{ type: "step-start" }, { type: "reasoning", text: "Look at billing" }, READ_CALL]),
      chunk(2, [READ_RESULT, { type: "text", text: "The webhook retries twice." }]),
    ]);

    expect(merged.map(({ type }) => type)).toStrictEqual([
      "step-start",
      "reasoning",
      "tool-read",
      "text",
    ]);
    expect(merged[2]).toMatchObject({ state: "output-available" });
  });

  it("keeps each tool call at its first position however many chunks update it", () => {
    const chunks = [
      chunk(1, [READ_CALL, { ...READ_CALL, toolCallId: "toolu_other" }]),
      chunk(2, [
        { type: "text", text: "Reading." },
        { ...READ_CALL, state: "output-streaming" },
      ]),
      chunk(3, [READ_RESULT, { ...READ_CALL, toolCallId: "toolu_other", state: "output-error" }]),
    ];
    const snapshot = structuredClone(chunks);

    const merged = mergeTaskParts(chunks);

    expect(
      merged.map((entry) => ("toolCallId" in entry ? entry.toolCallId : entry.type)),
    ).toStrictEqual(["toolu_read", "toolu_other", "text"]);
    expect(merged[0]).toMatchObject({ state: "output-available" });
    expect(merged[1]).toMatchObject({ state: "output-error" });
    expect(chunks).toStrictEqual(snapshot);
  });

  it("merges a long transcript in one pass", () => {
    const calls = Array.from({ length: 2000 }, (_, index) => ({
      ...READ_CALL,
      toolCallId: `toolu_${index}`,
    }));
    const results = calls.map((call) => ({ ...call, state: "output-available" }));

    const merged = mergeTaskParts([chunk(1, calls), chunk(2, results)]);

    expect(merged).toHaveLength(2000);
    expect(merged.every((entry) => "state" in entry && entry.state === "output-available")).toBe(
      true,
    );
  });
});

describe("subagentTranscriptSegments", () => {
  it("reads like the main transcript: a chain of steps, then the answer", () => {
    const segments = subagentTranscriptSegments([
      chunk(1, [{ type: "step-start" }, { type: "reasoning", text: "Look at billing" }]),
      chunk(2, [{ type: "text", text: "The webhook retries twice." }]),
    ]);

    expect(segments).toStrictEqual([
      {
        type: "chain",
        key: "chain-0",
        complete: true,
        items: [{ part: { type: "reasoning", text: "Look at billing" }, partIndex: 1 }],
        fullParts: new Map([[1, { type: "reasoning", text: "Look at billing" }]]),
      },
      { type: "text", key: "text-2", text: "The webhook retries twice." },
    ]);
  });

  it("hands each step over as the full part the subagent recorded, at its merged position", () => {
    const [chain] = subagentTranscriptSegments([
      chunk(1, [{ type: "step-start" }, READ_CALL]),
      chunk(2, [READ_RESULT]),
    ]);

    expect(chain).toMatchObject({
      type: "chain",
      complete: false,
      items: [{ part: READ_RESULT, partIndex: 1 }],
      fullParts: new Map([[1, READ_RESULT]]),
    });
  });

  it("leaves bookkeeping tools out of the steps", () => {
    const [chain] = subagentTranscriptSegments([
      chunk(1, [
        { type: "step-start" },
        {
          type: "tool-ToolSearch",
          toolCallId: "toolu_search",
          state: "output-available",
          input: { query: "select:WebFetch" },
          output: { matches: ["WebFetch"] },
        },
        READ_RESULT,
      ]),
    ]);

    expect(chain).toMatchObject({ items: [{ part: READ_RESULT, partIndex: 2 }] });
  });

  it("shows a Codex patch once, without the file change it already covers", () => {
    const segments = subagentTranscriptSegments([
      { cursor: 1, parts: HARNESS_CODEX_TURN_PARTS as unknown as TaskPartChunk["parts"] },
    ]);
    const stepTypes = segments.flatMap((segment) =>
      segment.type === "chain" ? segment.items.map((item) => item.part.type) : [],
    );

    expect(stepTypes).toContain("tool-apply_patch");
    expect(stepTypes).not.toContain("dynamic-tool");
  });

  it("drops a stretch of work that never showed a step", () => {
    const segments = subagentTranscriptSegments([
      chunk(1, [
        { type: "step-start" },
        { type: "text", text: "Nothing to look up." },
        { type: "step-start" },
      ]),
    ]);

    expect(segments.map(({ type }) => type)).toStrictEqual(["text"]);
  });

  it("renders nothing for an empty transcript", () => {
    expect(subagentTranscriptSegments([])).toStrictEqual([]);
  });
});
