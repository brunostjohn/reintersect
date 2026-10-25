import type { VoiceMemoSummary } from "@reintersect/voice";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { shortMemoSummary, validateSummary } from "./summary.ts";

const SUMMARY: VoiceMemoSummary = {
  version: 1,
  headline: "Pricing floor for Acme",
  gist: "The floor is forty and Sam agreed.",
  topics: [{ title: "Acme pricing", summary: "Floor set at forty.", segmentSeqs: [0, 1, 7, 1] }],
  items: [
    {
      kind: "agreement",
      text: "Floor is forty",
      speaker: 1,
      owner: null,
      addressee: null,
      segmentSeq: 1,
    },
    {
      kind: "action",
      text: "Send the quote",
      speaker: 0,
      owner: 4,
      addressee: null,
      segmentSeq: 0,
    },
    { kind: "ask", text: "Confirm the date", speaker: 0, owner: null, addressee: 1, segmentSeq: 9 },
  ],
};

describe("validateSummary", () => {
  it("keeps only seqs and speakers the memo actually has", () => {
    expect(
      validateSummary({
        summary: SUMMARY,
        seqs: new Set([0, 1]),
        speakerIndexes: new Set([0, 1]),
      }),
    ).toEqual({
      ...SUMMARY,
      topics: [{ title: "Acme pricing", summary: "Floor set at forty.", segmentSeqs: [0, 1] }],
      items: [SUMMARY.items[0]],
    });
  });
});

describe("shortMemoSummary", () => {
  it("uses the transcript itself for a short memo", () => {
    expect(shortMemoSummary("  On   my way ")).toEqual(
      Option.some({
        version: 1,
        headline: "On my way",
        gist: "On my way",
        topics: [],
        items: [],
      }),
    );
  });

  it("clips a long transcript at a word boundary", () => {
    const transcript = Array.from({ length: 40 }, () => "word").join(" ");
    const summary = Option.getOrThrow(shortMemoSummary(transcript));

    expect(summary.headline.length).toBeLessThanOrEqual(80);
    expect(summary.headline.endsWith("word…")).toBe(true);
  });

  it("has nothing to say about silence", () => {
    expect(shortMemoSummary("   ")).toEqual(Option.none());
  });
});
