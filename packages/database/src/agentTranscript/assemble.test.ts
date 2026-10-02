import type { TranscriptPart } from "./types.ts";
import { describe, expect, it } from "vitest";
import { assembleAssistantParts } from "./assemble.ts";
import { foldAssistantTranscript } from "./fold.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const MESSAGE_PARTS = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { type: "text", state: "done", text: "Here is the plan." },
  { type: "step-start", startedAt: 4000 },
  {
    type: "tool-EditFile",
    state: "output-available",
    toolCallId: "edit-1",
    output: { summary: "Edited files", changes: [] },
  },
  {
    type: "tool-ReportProgress",
    state: "output-available",
    toolCallId: "up-1",
    input: { update: "Halfway there." },
    output: { acknowledged: true },
  },
  { type: "source-url", sourceId: "source-1", url: "https://example.com" },
);

describe("assembleAssistantParts", () => {
  it("returns the original part objects in part order", () => {
    const assembled = assembleAssistantParts(foldAssistantTranscript(MESSAGE_PARTS));

    expect(assembled).toHaveLength(MESSAGE_PARTS.length);
    expect(assembled.every((part, index) => part === MESSAGE_PARTS[index])).toBe(true);
  });

  it("restores part order whatever order the rows arrive in", () => {
    const { segments, items } = foldAssistantTranscript(MESSAGE_PARTS);

    expect(
      assembleAssistantParts({ segments: [...segments].reverse(), items: [...items].reverse() }),
    ).toStrictEqual(MESSAGE_PARTS);
  });

  it("keeps a part that dedupe emptied, since hidden items still hold it", () => {
    const { items } = foldAssistantTranscript(MESSAGE_PARTS);

    expect(items.find(({ partIndex }) => partIndex === 4)).toMatchObject({
      hidden: true,
      part: MESSAGE_PARTS[4],
    });
  });
});
