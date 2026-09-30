import type { MemoryRecordResult } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { clipAtSentence, mirrorMemoryText, mirrorOperation } from "#memory/mirrorText";

const LONG_TEXT = "The circle agreed to ship the digest on a four hour window. ".repeat(12);

const EMPTY_RESULT: MemoryRecordResult = {
  added: [],
  superseded: [],
  skippedDuplicate: 0,
  blockedByForget: 0,
  droppedSecret: 0,
  supersedeRaced: 0,
  touchedScopes: [],
};

describe("clipAtSentence", () => {
  it("keeps short text whole", () => {
    expect(clipAtSentence("Ship the digest.")).toBe("Ship the digest.");
  });

  it("clips long text at the last sentence boundary inside the cap", () => {
    const clipped = clipAtSentence(LONG_TEXT);

    expect(clipped.length).toBeLessThanOrEqual(600);
    expect(clipped.endsWith("window.")).toBe(true);
  });

  it("ends with an ellipsis when no sentence boundary sits in the second half", () => {
    const clipped = clipAtSentence("word ".repeat(200));

    expect(clipped.endsWith("…")).toBe(true);
    expect(clipped.length).toBeLessThanOrEqual(601);
  });
});

describe("mirrorMemoryText", () => {
  it("keeps a secret out of mirrored text", () => {
    const text = mirrorMemoryText(
      "Fabia: rotate postgres://app:S3cr3tP4ss@db.internal:5432/staging before launch.",
    );

    expect(text).not.toContain("S3cr3tP4ss");
    expect(text).toContain("postgres://[value omitted]@");
  });
});

describe("mirrorOperation", () => {
  it("names what the record did", () => {
    expect(mirrorOperation(EMPTY_RESULT)).toBe("unchanged");
    expect(
      mirrorOperation({ ...EMPTY_RESULT, superseded: [{ previousId: "old", newId: "new" }] }),
    ).toBe("superseded");
  });
});
