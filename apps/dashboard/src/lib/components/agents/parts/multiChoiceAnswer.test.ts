import type { MultiChoiceQuestion } from "$lib/components/agents/clientTools/multiChoice/lib";
import { describe, expect, it } from "vitest";
import { multiChoiceAnswerLine, multiChoiceReplyLine } from "./multiChoiceAnswer";

const QUESTION: MultiChoiceQuestion = {
  title: "Which surfaces should match the card?",
  multiSelect: true,
  replies: [
    { reply: "Terminal", replySubtitle: "The shell output.", recommended: true },
    { reply: "Diff viewer", replySubtitle: "Changed files." },
    { reply: "Browser", replySubtitle: "The preview pane." },
  ],
};

describe("multiChoiceReplyLine", () => {
  it("marks the recommended reply", () => {
    expect(multiChoiceReplyLine(QUESTION, "Terminal")).toBe("Terminal (Recommended)");
  });

  it("leaves any other reply as offered", () => {
    expect(multiChoiceReplyLine(QUESTION, "Browser")).toBe("Browser");
  });

  it("leaves the reply as offered when the question is no longer known", () => {
    expect(multiChoiceReplyLine(undefined, "Terminal")).toBe("Terminal");
  });

  it("gives each of several chosen replies its own line", () => {
    expect(
      ["Terminal", "Diff viewer"].map((reply) => multiChoiceReplyLine(QUESTION, reply)),
    ).toEqual(["Terminal (Recommended)", "Diff viewer"]);
  });
});

describe("multiChoiceAnswerLine", () => {
  it("shows nothing for an answer missing its choice", () => {
    expect(multiChoiceAnswerLine(QUESTION, { selected: "reply" })).toBeUndefined();
    expect(multiChoiceAnswerLine(QUESTION, undefined)).toBeUndefined();
  });

  it("shows a single chosen reply, marking it when recommended", () => {
    expect(
      multiChoiceAnswerLine(QUESTION, {
        question: QUESTION.title,
        selected: "reply",
        reply: "Terminal",
      }),
    ).toBe("Terminal (Recommended)");
  });

  it("shows a typed answer as written", () => {
    expect(
      multiChoiceAnswerLine(QUESTION, {
        question: QUESTION.title,
        selected: "userTyped",
        answer: "Only the terminal for now",
      }),
    ).toBe("Only the terminal for now");
  });

  it("reads a skipped question as skipped", () => {
    expect(multiChoiceAnswerLine(QUESTION, { question: QUESTION.title, selected: "skipped" })).toBe(
      "Skipped",
    );
  });
});
