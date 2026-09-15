import type { PartByType } from "./types";
import { describe, expect, it } from "vitest";
import { getReasoningActivity, getReasoningDetail } from "./reasoningActivity";
import { ongoingLabel, settledLabel } from "./sentence";

const SUMMARY =
  "The worker retries on 429 but not on 402, so a billing failure surfaces straight away.";

const BODY =
  "Each attempt doubles the backoff and jitters it, which spreads a provider outage out.";

const CODEX_TEXT = `**The retry ladder**\n\n${BODY}`;

const reasoningPart = (
  text: string,
  state: "streaming" | "done" = "done",
): PartByType<"reasoning"> => ({ type: "reasoning", state, text });

describe("getReasoningDetail", () => {
  it("keeps a single-paragraph summary so the step has something to expand", () => {
    expect(getReasoningDetail(reasoningPart(SUMMARY))).toBe(SUMMARY);
  });

  it("trims the whitespace a stream leaves around a single-paragraph summary", () => {
    expect(getReasoningDetail(reasoningPart(`  ${SUMMARY}  `))).toBe(SUMMARY);
  });

  it("holds back a closed heading so the step never repeats its own label", () => {
    expect(getReasoningDetail(reasoningPart("**Planning the retry ladder**"))).toBe("");
  });

  it("holds back a heading whose closing stars have not arrived yet", () => {
    expect(getReasoningDetail(reasoningPart("**Planning the retry ladder", "streaming"))).toBe("");
  });

  it("keeps everything after a Codex heading line, blank line and all", () => {
    expect(getReasoningDetail(reasoningPart(CODEX_TEXT))).toBe(`\n${BODY}`);
  });

  it("keeps everything after the first line when there is no heading", () => {
    expect(getReasoningDetail(reasoningPart(`First pass over the failure modes.\n${BODY}`))).toBe(
      BODY,
    );
  });

  it("gives nothing back for text that is empty or only whitespace", () => {
    expect(getReasoningDetail(reasoningPart(""))).toBe("");
    expect(getReasoningDetail(reasoningPart("   "))).toBe("");
    expect(getReasoningDetail(reasoningPart("A first line.\n   "))).toBe("");
  });
});

describe("getReasoningActivity", () => {
  it("reads a streaming single-paragraph summary as an open thought", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "streaming"))).toEqual({
      icon: { type: "brain" },
      label: ongoingLabel("Thinking"),
    });
  });

  it("settles a single-paragraph summary on the reasoned label", () => {
    expect(getReasoningActivity(reasoningPart(SUMMARY, "done"))).toEqual({
      icon: { type: "brain" },
      label: settledLabel("Reasoned"),
    });
  });

  it("still labels a heading-only step with the heading itself", () => {
    expect(
      getReasoningActivity(reasoningPart("**Planning the retry ladder**", "streaming")),
    ).toEqual({
      icon: { type: "dot" },
      label: ongoingLabel("Planning the retry ladder"),
    });
    expect(getReasoningActivity(reasoningPart("**Planning the retry ladder", "done"))).toEqual({
      icon: { type: "dot" },
      label: settledLabel("Planning the retry ladder"),
    });
  });

  it.each(["\n", "\r\n"])(
    "reads only the heading before a large body separated by %j",
    (newline) => {
      const body = `Later **headings** stay in the detail.${newline}`.repeat(25_000);
      const part = reasoningPart(`  **The retry ladder**  ${newline}${body}`, "streaming");

      expect(getReasoningActivity(part)).toEqual({
        icon: { type: "brain" },
        label: ongoingLabel("Thinking about the retry ladder"),
      });
      expect(getReasoningDetail(part)).toBe(body);
    },
  );

  it("keeps the wording a Codex heading with a body already had", () => {
    expect(getReasoningActivity(reasoningPart(CODEX_TEXT, "streaming"))).toEqual({
      icon: { type: "brain" },
      label: ongoingLabel("Thinking about the retry ladder"),
    });
    expect(getReasoningActivity(reasoningPart(CODEX_TEXT, "done"))).toEqual({
      icon: { type: "brain" },
      label: settledLabel("Thought about the retry ladder"),
    });
  });
});
