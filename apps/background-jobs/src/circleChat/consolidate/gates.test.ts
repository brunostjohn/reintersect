import type { ConsolidationAliases } from "./gates.ts";
import type { ConsolidateAnswer } from "./prompt.ts";
import { describe, expect, it } from "@effect/vitest";
import { HashSet } from "effect";
import { reviewConsolidation } from "./gates.ts";

const ALIASES: ConsolidationAliases = {
  cards: new Map([
    ["C1", "post-1"],
    ["C2", "post-2"],
    ["C3", "post-3"],
  ]),
  messages: new Map([
    ["M1", { id: "m-1", postId: "post-1" }],
    ["M2", { id: "m-2", postId: "post-1" }],
    ["M3", { id: "m-3", postId: "post-2" }],
  ]),
  firstMessages: HashSet.make("m-1"),
  personTitled: HashSet.make("post-3"),
  titles: new Map([
    ["post-1", "Pricing page"],
    ["post-2", "Launch email"],
    ["post-3", "Hiring plan"],
  ]),
};

const EMPTY: ConsolidateAnswer = { merges: [], splits: [], renames: [] };

describe("reviewConsolidation", () => {
  it("maps aliases back to conversation and message ids", () => {
    expect(
      reviewConsolidation(
        {
          merges: [{ conversations: ["C1", "C2"], into: "C1", reason: "Same launch" }],
          splits: [
            { conversation: "C1", fromMessage: "M2", titleHint: "Annual toggle", reason: "Drift" },
          ],
          renames: [{ conversation: "C2", title: "Launch email copy", reason: "Clearer" }],
        },
        ALIASES,
      ),
    ).toEqual({
      output: {
        merges: [
          { conversationIds: ["post-1", "post-2"], intoId: "post-1", reason: "Same launch" },
        ],
        splits: [
          {
            conversationId: "post-1",
            fromMessageId: "m-2",
            titleHint: "Annual toggle",
            reason: "Drift",
          },
        ],
        renames: [{ conversationId: "post-2", title: "Launch email copy", reason: "Clearer" }],
      },
      problems: [],
    });
  });

  it("drops merges that keep an outside conversation or name too few", () => {
    const { output, problems } = reviewConsolidation(
      {
        ...EMPTY,
        merges: [
          { conversations: ["C1", "C1"], into: "C1", reason: "" },
          { conversations: ["C1", "C2"], into: "C3", reason: "" },
          { conversations: ["C1", "C9"], into: "C1", reason: "" },
        ],
      },
      ALIASES,
    );

    expect(output.merges).toEqual([]);
    expect(problems).toEqual([
      "Merge 1 needs at least two conversations",
      "Merge 2 keeps a conversation it doesn't merge",
      "Merge 3 names unknown C9",
    ]);
  });

  it("only splits a conversation from one of its own later messages", () => {
    const { output, problems } = reviewConsolidation(
      {
        ...EMPTY,
        splits: [
          { conversation: "C1", fromMessage: "M1", titleHint: "Anything", reason: "" },
          { conversation: "C1", fromMessage: "M3", titleHint: "Anything", reason: "" },
        ],
      },
      ALIASES,
    );

    expect(output.splits).toEqual([]);
    expect(problems).toEqual([
      "Split 1 starts at the conversation's first message",
      "Split 2 starts at a message from another conversation",
    ]);
  });

  it("never renames a person's title and checks the title rules", () => {
    const { output, problems } = reviewConsolidation(
      {
        ...EMPTY,
        renames: [
          { conversation: "C3", title: "Hiring for Q4", reason: "" },
          { conversation: "C1", title: "Pricing page.", reason: "" },
          { conversation: "C2", title: "launch email", reason: "" },
        ],
      },
      ALIASES,
    );

    expect(output.renames).toEqual([]);
    expect(problems).toEqual([
      "Rename 1 renames a conversation a person titled",
      "Rename 2 has a title that breaks the rules: trailingPeriod",
      "Rename 3 keeps the same title",
    ]);
  });
});
