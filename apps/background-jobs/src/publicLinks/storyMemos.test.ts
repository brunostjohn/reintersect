import type { JSONContent } from "@tiptap/core";
import type { StoryMemoFreezeRow } from "./storyMemos.ts";
import { describe, expect, it } from "@effect/vitest";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { freezeStoryMemos } from "./storyMemos.ts";

type Speaker = StoryMemoFreezeRow["segments"][number]["speaker"];

const sam = { id: "person-sam", kind: "external" as const, name: "Sam Lee", member: null };

const speaker = (index: number, overrides: Partial<Speaker> = {}): Speaker => ({
  index,
  resolution: "auto",
  person: null,
  ...overrides,
});

const memoRow = (overrides: Partial<StoryMemoFreezeRow> = {}): StoryMemoFreezeRow => ({
  fileUploadId: "upload-spoken",
  status: "ready",
  segments: [
    { text: "Forty is the floor.", speaker: speaker(0, { person: { ...sam, mergedInto: null } }) },
    {
      text: "Confirmed.",
      speaker: speaker(1, { resolution: "confirmed", person: { ...sam, mergedInto: null } }),
    },
    { text: "Who said that?", speaker: speaker(2, { resolution: "unknown" }) },
  ],
  ...overrides,
});

const memoNode = (id: string) =>
  voiceMemoNode({ id, durationMs: 64_000, peaks: [0.5], mimeType: "audio/webm", size: 1 });

const content: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "From the Acme call" }] },
    memoNode("upload-spoken"),
    memoNode("upload-pending"),
  ],
};

describe("freezeStoryMemos", () => {
  it("swaps a ready memo for its transcript lines, guessed speakers marked probable", () => {
    const frozen = freezeStoryMemos({
      content,
      memos: [memoRow(), memoRow({ fileUploadId: "upload-pending", status: "pending" })],
    });

    expect(frozen.memos).toStrictEqual([
      {
        lines: [
          { speaker: "Sam Lee", probable: true, text: "Forty is the floor." },
          { speaker: "Sam Lee", probable: false, text: "Confirmed." },
          { speaker: "Voice 3", probable: false, text: "Who said that?" },
        ],
      },
    ]);
    expect(frozen.content.content).toStrictEqual([
      { type: "paragraph", content: [{ type: "text", text: "From the Acme call" }] },
      memoNode("upload-pending"),
    ]);
    expect(JSON.stringify(frozen.memos)).not.toContain("upload-");
  });

  it("leaves a memo the message doesn't hold, or one without words, in place", () => {
    const frozen = freezeStoryMemos({
      content,
      memos: [
        memoRow({ fileUploadId: "upload-elsewhere" }),
        memoRow({ fileUploadId: "upload-pending", segments: [] }),
      ],
    });

    expect(frozen.memos).toStrictEqual([]);
    expect(frozen.content).toStrictEqual(content);
  });
});
