import type { MultiChoiceQuestion } from "./lib";
import { describe, expect, it } from "vitest";
import { multiChoiceOutput, pendingAnswer, togglePick } from "./lib";

const reply = (label: string) => ({ reply: label, replySubtitle: `${label} in detail.` });

const SURFACES: MultiChoiceQuestion = {
  title: "Which surfaces should match the card?",
  multiSelect: true,
  replies: [reply("Terminal"), reply("Diff viewer"), reply("File preview"), reply("Browser")],
};

const CONTAINMENT: MultiChoiceQuestion = {
  title: "Keep wheel containment?",
  replies: [reply("Yes"), reply("No")],
};

const pickInSequence = (labels: ReadonlyArray<string>) =>
  labels.reduce<ReadonlyArray<string>>(
    (picks, label) => togglePick({ replies: SURFACES.replies, picks, reply: label }),
    [],
  );

describe("togglePick", () => {
  it("adds a reply that was not picked", () => {
    expect(togglePick({ replies: SURFACES.replies, picks: [], reply: "Diff viewer" })).toEqual([
      "Diff viewer",
    ]);
  });

  it("removes a reply that was already picked", () => {
    expect(
      togglePick({
        replies: SURFACES.replies,
        picks: ["Terminal", "Diff viewer"],
        reply: "Terminal",
      }),
    ).toEqual(["Diff viewer"]);
  });

  it("keeps the picks in the order the replies were offered, whatever order they were picked in", () => {
    expect(pickInSequence(["Browser", "Terminal", "File preview"])).toEqual([
      "Terminal",
      "File preview",
      "Browser",
    ]);
  });

  it("returns to nothing picked when every pick is toggled off again", () => {
    expect(pickInSequence(["Browser", "Terminal", "Browser", "Terminal"])).toEqual([]);
  });

  it("ignores a reply the question never offered", () => {
    expect(togglePick({ replies: SURFACES.replies, picks: ["Terminal"], reply: "Editor" })).toEqual(
      ["Terminal"],
    );
  });
});

describe("pendingAnswer", () => {
  it("confirms the picks as several replies", () => {
    expect(pendingAnswer("", pickInSequence(["Browser", "Terminal"]))).toEqual({
      selected: "replies",
      replies: ["Terminal", "Browser"],
    });
  });

  it("sends a typed answer, trimmed", () => {
    expect(pendingAnswer("  Only the terminal for now  ", [])).toEqual({
      selected: "userTyped",
      answer: "Only the terminal for now",
    });
  });

  it("prefers the typed answer when both are present", () => {
    expect(pendingAnswer("Something else", ["Terminal"])).toEqual({
      selected: "userTyped",
      answer: "Something else",
    });
  });

  it("skips when nothing is picked and nothing meaningful is typed", () => {
    expect(pendingAnswer("", [])).toEqual({ selected: "skipped" });
    expect(pendingAnswer("   ", [])).toEqual({ selected: "skipped" });
  });
});

describe("multiChoiceOutput", () => {
  it("answers a mixed prompt in question order, echoing each title", () => {
    expect(
      multiChoiceOutput([SURFACES, CONTAINMENT], {
        0: pendingAnswer("", pickInSequence(["File preview", "Terminal"])),
        1: { selected: "reply", reply: "Yes" },
      }),
    ).toEqual({
      answers: [
        {
          question: "Which surfaces should match the card?",
          selected: "replies",
          replies: ["Terminal", "File preview"],
        },
        { question: "Keep wheel containment?", selected: "reply", reply: "Yes" },
      ],
    });
  });

  it("skips every question left unanswered", () => {
    expect(
      multiChoiceOutput([SURFACES, CONTAINMENT], {
        1: pendingAnswer("Leave it as it is", []),
      }),
    ).toEqual({
      answers: [
        { question: "Which surfaces should match the card?", selected: "skipped" },
        { question: "Keep wheel containment?", selected: "userTyped", answer: "Leave it as it is" },
      ],
    });
  });
});
