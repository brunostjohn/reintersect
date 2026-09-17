import type { PartByType } from "./types";
import { describe, expect, it } from "vitest";
import {
  getReasoningActivity,
  getReasoningDetail,
  getReasoningHeading,
  splitReasoningSentences,
  startsWithReasoningHeading,
} from "./reasoningActivity";
import { ongoingLabel, settledLabel } from "./sentence";

const SUMMARY =
  "The worker retries on 429 but not on 402, so a billing failure surfaces straight away.";

const BODY =
  "Each attempt doubles the backoff and jitters it, which spreads a provider outage out.";

const CODEX_TEXT = `**The retry ladder**\n\n${BODY}`;

const BRAIN = { type: "brain" } as const;

const reasoningPart = (
  text: string,
  state: "streaming" | "done" = "done",
): PartByType<"reasoning"> => ({ type: "reasoning", state, text });

describe("getReasoningHeading", () => {
  it("reads a closed heading and one whose stars have not closed yet", () => {
    expect(getReasoningHeading("**Planning the retry ladder**")).toBe("Planning the retry ladder");
    expect(getReasoningHeading("**Planning the retry")).toBe("Planning the retry");
  });

  it("looks past the blank lines a Codex part opens with", () => {
    expect(getReasoningHeading(`\n\n**The retry ladder**\n\n${BODY}`)).toBe("The retry ladder");
    expect(getReasoningHeading(`  **The retry ladder**  \r\n${BODY}`)).toBe("The retry ladder");
  });

  it("gives nothing back for prose, inline bold or an empty part", () => {
    expect(getReasoningHeading(SUMMARY)).toBeUndefined();
    expect(getReasoningHeading(`**Bold** then more words\n${BODY}`)).toBeUndefined();
    expect(getReasoningHeading("")).toBeUndefined();
  });
});

describe("startsWithReasoningHeading", () => {
  it("recognises closed and still-streaming headings on the first written line", () => {
    expect(startsWithReasoningHeading("**Planning the retry ladder**")).toBe(true);
    expect(startsWithReasoningHeading("**Planning the retry")).toBe(true);
    expect(startsWithReasoningHeading(`  **The retry ladder**  \n${BODY}`)).toBe(true);
    expect(startsWithReasoningHeading("\n\n**The retry ladder**")).toBe(true);
  });

  it("treats prose and inline bold as no heading", () => {
    expect(startsWithReasoningHeading(SUMMARY)).toBe(false);
    expect(startsWithReasoningHeading(`**Bold** then more words\n${BODY}`)).toBe(false);
    expect(startsWithReasoningHeading("")).toBe(false);
  });
});

describe("getReasoningDetail", () => {
  it("keeps a single-paragraph summary so the step has something to expand", () => {
    expect(getReasoningDetail(reasoningPart(SUMMARY))).toBe(SUMMARY);
  });

  it("trims the whitespace a stream leaves around a single-paragraph summary", () => {
    expect(getReasoningDetail(reasoningPart(`  ${SUMMARY}  `))).toBe(SUMMARY);
  });

  it("holds back a closed heading so the step never repeats its own label", () => {
    expect(getReasoningDetail(reasoningPart("**Planning the retry ladder**"))).toBe("");
    expect(getReasoningDetail(reasoningPart("\n\n**Planning the retry ladder**"))).toBe("");
  });

  it("holds back a heading whose closing stars have not arrived yet", () => {
    expect(getReasoningDetail(reasoningPart("**Planning the retry ladder", "streaming"))).toBe("");
  });

  it("drops the blank line the real Codex shape puts under its heading", () => {
    expect(getReasoningDetail(reasoningPart(CODEX_TEXT))).toBe(BODY);
    expect(getReasoningDetail(reasoningPart(`**The retry ladder**\n${BODY}`))).toBe(BODY);
  });

  it("keeps the whole text when the first line is not a heading", () => {
    const text = `First pass over the failure modes.\n${BODY}`;

    expect(getReasoningDetail(reasoningPart(text))).toBe(text);
    expect(getReasoningDetail(reasoningPart("A first line.\n   "))).toBe("A first line.");
  });

  it("gives nothing back for text that is empty or only whitespace", () => {
    expect(getReasoningDetail(reasoningPart(""))).toBe("");
    expect(getReasoningDetail(reasoningPart("   "))).toBe("");
  });
});

describe("splitReasoningSentences", () => {
  it("breaks a paragraph into the sentences it is made of", () => {
    expect(splitReasoningSentences("One. Two! Three?")).toEqual(["One.", "Two!", "Three?"]);
  });

  it("breaks on line endings before sentences", () => {
    expect(splitReasoningSentences("Line one.\nLine two.")).toEqual(["Line one.", "Line two."]);
    expect(splitReasoningSentences("Line one.\r\n\r\nLine two.")).toEqual([
      "Line one.",
      "Line two.",
    ]);
  });

  it("keeps the half-written tail a stream is still filling in", () => {
    expect(splitReasoningSentences("Done. Partial sent")).toEqual(["Done.", "Partial sent"]);
  });

  it("gives nothing back for empty or blank text", () => {
    expect(splitReasoningSentences("")).toEqual([]);
    expect(splitReasoningSentences("  \n \n")).toEqual([]);
  });
});

describe("getReasoningActivity", () => {
  it("reads a streaming single-paragraph summary as an open thought", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "streaming"))).toEqual({
      icon: BRAIN,
      label: ongoingLabel("Thinking"),
    });
  });

  it("settles a single-paragraph summary on the reasoned label", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "done"))).toEqual({
      icon: BRAIN,
      label: settledLabel("Reasoned"),
    });
  });

  it("still labels a heading-only step with the heading itself", () => {
    expect(
      getReasoningActivity(reasoningPart("**Planning the retry ladder**", "streaming")),
    ).toEqual({
      icon: BRAIN,
      label: ongoingLabel("Planning the retry ladder"),
    });
    expect(getReasoningActivity(reasoningPart("**Planning the retry ladder", "done"))).toEqual({
      icon: BRAIN,
      label: settledLabel("Planning the retry ladder"),
    });
  });

  it.each(["\n", "\r\n"])(
    "reads only the heading before a large body separated by %j",
    (newline) => {
      const body = `Later **headings** stay in the detail.${newline}`.repeat(25_000);
      const part = reasoningPart(`  **The retry ladder**  ${newline}${body}`, "streaming");

      expect(getReasoningActivity(part)).toEqual({
        icon: BRAIN,
        label: ongoingLabel("Thinking about the retry ladder"),
      });
      expect(getReasoningDetail(part)).toBe(body.trim());
    },
  );

  it("keeps the wording a Codex heading with a body already had", () => {
    expect(getReasoningActivity(reasoningPart(CODEX_TEXT, "streaming"))).toEqual({
      icon: BRAIN,
      label: ongoingLabel("Thinking about the retry ladder"),
    });
    expect(getReasoningActivity(reasoningPart(CODEX_TEXT, "done"))).toEqual({
      icon: BRAIN,
      label: settledLabel("Thought about the retry ladder"),
    });
  });
});

describe("getReasoningActivity with a duration", () => {
  it("counts beside an open thought that has no heading", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "streaming"), "12s")).toEqual({
      icon: BRAIN,
      label: "Thinking… (12s)",
    });
  });

  it("settles a headingless thought on the time it took", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "done"), "24s")).toEqual({
      icon: BRAIN,
      label: "Thought for 24s.",
    });
  });

  it("leaves a Codex heading alone even when the time is known", () => {
    expect(getReasoningActivity(reasoningPart(CODEX_TEXT, "done"), "24s")).toEqual({
      icon: BRAIN,
      label: settledLabel("Thought about the retry ladder"),
    });
  });

  it("never leaves an empty settled thought on the open label", () => {
    expect(getReasoningActivity(reasoningPart("", "streaming"))).toEqual({
      icon: BRAIN,
      label: ongoingLabel("Thinking"),
    });
    expect(getReasoningActivity(reasoningPart("", "done"))).toEqual({
      icon: BRAIN,
      label: "Reasoned.",
    });
    expect(getReasoningActivity(reasoningPart("", "done"), "3s")).toEqual({
      icon: BRAIN,
      label: "Thought for 3s.",
    });
  });
});
