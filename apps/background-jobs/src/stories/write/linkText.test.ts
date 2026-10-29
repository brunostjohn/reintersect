import type { StoryInlineLink } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { linkedParts, StoryLinkedPart } from "#stories/write/linkText";

const ANA = { type: "mention", attrs: { itemType: "person", id: "member_ana", text: "Ana Lima" } };

const PLAN = {
  type: "externalReference",
  attrs: { identifier: "post:post_1", title: "Beta plan" },
};

const link = (text: string, node: StoryInlineLink["node"], matchCase = true): StoryInlineLink => ({
  keys: ["e1"],
  text,
  matchCase,
  node,
});

describe("linkedParts", () => {
  it("leaves text without a named link as one part", () => {
    expect(linkedParts("The beta ships Friday.", [link("Ana Lima", ANA)])).toStrictEqual([
      StoryLinkedPart.Text({ text: "The beta ships Friday." }),
    ]);
  });

  it("links the first whole-word occurrence of each name and title", () => {
    expect(
      linkedParts("Ana Lima moved the beta plan, and Ana Lima said so.", [
        link("Ana Lima", ANA),
        link("Beta plan", PLAN, false),
      ]),
    ).toStrictEqual([
      StoryLinkedPart.Link({ node: ANA }),
      StoryLinkedPart.Text({ text: " moved the " }),
      StoryLinkedPart.Link({ node: PLAN }),
      StoryLinkedPart.Text({ text: ", and Ana Lima said so." }),
    ]);
  });

  it("prefers the full name, links a person once, and keeps names case sensitive", () => {
    expect(
      linkedParts("Ana Lima and ana agreed.", [link("Ana", ANA), link("Ana Lima", ANA)]),
    ).toStrictEqual([
      StoryLinkedPart.Link({ node: ANA }),
      StoryLinkedPart.Text({ text: " and ana agreed." }),
    ]);
    expect(linkedParts("Banana splits.", [link("Ana", ANA)])).toStrictEqual([
      StoryLinkedPart.Text({ text: "Banana splits." }),
    ]);
  });
});
