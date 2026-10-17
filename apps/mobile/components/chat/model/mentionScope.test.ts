/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import { inDirectMessageScope } from "./mentionScope";

const item = (id: string, type: MentionSuggestionItem["type"]): MentionSuggestionItem => ({
  id,
  type,
  text: id,
});

describe("inDirectMessageScope", () => {
  it("keeps only the partner among people and everything that isn't a person", () => {
    const items = [
      item("member-kai", "person"),
      item("member-ada", "person"),
      item("circle-launch", "circle"),
      item("reintersect", "reintersect"),
    ];

    expect(inDirectMessageScope(items, "member-kai").map(({ id }) => id)).toStrictEqual([
      "member-kai",
      "circle-launch",
      "reintersect",
    ]);
  });
});
