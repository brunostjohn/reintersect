import { describe, expect, it } from "@effect/vitest";
import { decisionMemoryText } from "#memory/decisionMirror";

const LONG_SUMMARY = `${"The circle agreed to ship the digest on a four hour window. ".repeat(12)}`;

describe("decisionMemoryText", () => {
  it("joins the title and the summary into one memory", () => {
    expect(
      decisionMemoryText({
        summaryText: "Reactions stay off until the digest lands.",
        titleText: "Reactions ship after the digest",
      }),
    ).toBe("Reactions ship after the digest. Reactions stay off until the digest lands.");
  });

  it("keeps a single terminator when the title already ends in one", () => {
    expect(
      decisionMemoryText({
        summaryText: "Small circles stay instant.",
        titleText: "Digest windows are four hours.",
      }),
    ).toBe("Digest windows are four hours. Small circles stay instant.");
  });

  it("keeps a secret out of the mirrored decision", () => {
    const text = decisionMemoryText({
      summaryText: "The worker reads postgres://app:S3cr3tP4ss@db.internal:5432/staging on boot.",
      titleText: "Staging worker connection",
    });

    expect(text).not.toContain("S3cr3tP4ss");
    expect(text).toContain("postgres://[value omitted]@");
  });

  it("clips a long decision at a sentence boundary", () => {
    const text = decisionMemoryText({
      summaryText: LONG_SUMMARY,
      titleText: "Digest windows",
    });

    expect(text.length).toBeLessThanOrEqual(600);
    expect(text.endsWith("window.")).toBe(true);
  });
});
