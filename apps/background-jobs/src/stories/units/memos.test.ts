import type { JSONContent } from "@tiptap/core";
import type { VoiceMemoTextRow } from "#ai/voiceMemoTexts";
import { describe, expect, it } from "@effect/vitest";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { STORY_MEMO_FREEZE_SELECT } from "#publicLinks/storyMemos";
import { memoEvidenceTexts, memoMessageText, memoUnitTexts, NO_STORY_MEMOS } from "./memos.ts";

const SUMMARY = {
  version: 1 as const,
  headline: "Pricing floor for Acme",
  gist: "The floor stays at forty.",
  topics: [],
  items: [],
};

const sam = {
  id: "person-sam",
  kind: "external" as const,
  name: "Sam Lee",
  member: null,
  mergedInto: null,
};

type Speaker = VoiceMemoTextRow["segments"][number]["speaker"];

const speaker = (index: number, overrides: Partial<Speaker> = {}): Speaker => ({
  index,
  resolution: "auto",
  person: null,
  ...overrides,
});

const memoRow = (overrides: Partial<VoiceMemoTextRow> = {}): VoiceMemoTextRow => ({
  fileUploadId: "upload-memo",
  durationMs: 102_000,
  status: "ready",
  summary: SUMMARY,
  segments: [
    { startMs: 3000, text: "Forty is the floor.", speaker: speaker(0, { person: sam }) },
    { startMs: 9000, text: "Agreed.", speaker: speaker(1, { resolution: "unknown" }) },
  ],
  ...overrides,
});

const memoNode = (id: string) =>
  voiceMemoNode({ id, durationMs: 102_000, peaks: [], mimeType: "audio/webm", size: 1 });

const said = (...memoIds: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Listen to this" }] },
    ...memoIds.map(memoNode),
  ],
});

const memoOnly = (id: string): JSONContent => ({ type: "doc", content: [memoNode(id)] });

describe("memoMessageText", () => {
  it("reads a ready memo as its transcript after the message's own words", () => {
    expect(
      memoMessageText({ content: said("upload-memo"), memos: memoUnitTexts([memoRow()]) }),
    ).toBe(
      [
        "Listen to this",
        "Pricing floor for Acme. The floor stays at forty.",
        "[0:03] Sam Lee (external): Forty is the floor.",
        "[0:09] Voice 2: Agreed.",
      ].join("\n"),
    );
  });

  it("credits a guessed speaker as probable in writer evidence", () => {
    const text = memoMessageText({
      content: memoOnly("upload-memo"),
      memos: memoEvidenceTexts([memoRow()]),
    });

    expect(text).toContain("[0:03] Sam Lee (probably) (external): Forty is the floor.");
    expect(text).toContain("Summary: The floor stays at forty.");
  });

  it("keeps unit text free of the audio's asset id and duration marker", () => {
    const text = memoMessageText({
      content: memoOnly("upload-memo"),
      memos: memoUnitTexts([memoRow()]),
    });

    expect(text).not.toContain("upload-memo");
    expect(text).not.toContain("voice memo");
  });

  it.each(["pending", "transcribing", "failed"] as const)(
    "gives a %s memo no text of its own, never a pending marker",
    (status) => {
      const memos = [memoRow({ status })];

      expect(
        memoMessageText({ content: memoOnly("upload-memo"), memos: memoUnitTexts(memos) }),
      ).toBe("");
      expect(
        memoMessageText({ content: memoOnly("upload-memo"), memos: memoEvidenceTexts(memos) }),
      ).toBe("");
      expect(memoMessageText({ content: said("upload-memo"), memos: memoUnitTexts(memos) })).toBe(
        "Listen to this",
      );
    },
  );

  it("gives a ready memo without spoken words no text", () => {
    const silent = [memoRow({ summary: null, segments: [] })];

    expect(
      memoMessageText({ content: memoOnly("upload-memo"), memos: memoEvidenceTexts(silent) }),
    ).toBe("");
  });

  it("reads only the memos this message holds, never one hosted elsewhere", () => {
    expect(
      memoMessageText({
        content: said("upload-elsewhere"),
        memos: memoEvidenceTexts([memoRow()]),
      }),
    ).toBe("Listen to this");
    expect(memoMessageText({ content: said("upload-memo"), memos: NO_STORY_MEMOS })).toBe(
      "Listen to this",
    );
  });

  it("drops the memo's stand-in label from plain text", () => {
    expect(memoMessageText({ content: memoOnly("upload-memo"), memos: NO_STORY_MEMOS })).toBe("");
    expect(memoMessageText({ content: null, memos: NO_STORY_MEMOS })).toBe("");
  });
});

describe("memo selects", () => {
  it.each([
    ["units and writer evidence", VOICE_MEMO_TEXT_SELECT],
    ["the public story snapshot", STORY_MEMO_FREEZE_SELECT],
  ])("never read voiceprints, voice clips or embeddings for %s", (_, select) => {
    const shape = JSON.stringify(select).toLowerCase();

    expect(shape).not.toContain("voiceprint");
    expect(shape).not.toContain("clip");
    expect(shape).not.toContain("embedding");
  });
});
