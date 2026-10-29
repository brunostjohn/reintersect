import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { createTextAnchor, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Option } from "effect";
import { evidence, evidenceMap } from "#stories/write/testFixtures";
import { steerProblems } from "./steerProblems.ts";
import { locatePassage } from "./steerText.ts";

const HIDDEN = { type: STORY_NODE.hiddenInline, attrs: { id: "abcdefghijklmnopqrstuv" } };

const passageOf = (block: StoryNodeJson, exact: string) => {
  const blockText = `${(block.content ?? [])
    .map((node) => projectAnchorText({ type: node.type, attrs: node.attrs, text: node.text }))
    .join("")}\n`;
  const start = blockText.indexOf(exact);

  return Option.getOrThrow(
    locatePassage({
      block,
      anchor: createTextAnchor({ text: blockText, start, end: start + exact.length }),
      gates: { passGate: null, sectionGate: null },
    }),
  );
};

const problemsOf = (block: StoryNodeJson, sentences: ReadonlyArray<string>) =>
  steerProblems({
    scope: { evidence: new Map(), covered: () => true },
    mode: "style",
    passage: passageOf(block, "ship Friday"),
    instruction: "make it clearer",
  })({
    sentences: sentences.map((value) => ({ text: value, cite: [] })),
    changed: true,
    note: null,
  });

const PRIVATE = paragraph("p1", text("We ship Friday"), HIDDEN, text(" to the client."));

const PLAIN = paragraph("p2", text("We ship Friday to the client."));

describe("steerProblems", () => {
  it("accepts a rewrite that keeps the marker, and never reads it as a new number", () => {
    expect(problemsOf(PRIVATE, ["We plan to ship Friday⟪1⟫ for the client."])).toStrictEqual([]);
  });

  it("asks for a marker the rewrite dropped", () => {
    expect(problemsOf(PRIVATE, ["We plan to ship Friday for the client."])).toStrictEqual([
      "Keep ⟪1⟫ in your sentences, each exactly once and in this order, and write no other marker.",
    ]);
  });

  it("asks to leave out a marker the passage doesn't have", () => {
    expect(problemsOf(PLAIN, ["We plan to ship Friday⟪1⟫ for the client."])).toStrictEqual([
      "Leave out every marker, because the passage has none.",
    ]);
  });

  it("asks a cited rewrite to say probably when it credits a guessed voice", () => {
    const rewrite = (value: string) =>
      steerProblems({
        scope: {
          evidence: evidenceMap([
            evidence("e7", {
              kind: "callSegment",
              speakers: [
                {
                  name: "Fabia Rossi",
                  personId: "person_fabia",
                  credit: "probable",
                  labeledAt: Option.none(),
                },
              ],
            }),
          ]),
          covered: () => true,
        },
        mode: "cited",
        passage: passageOf(PLAIN, "ship Friday"),
        instruction: "say who wants it",
      })({ sentences: [{ text: value, cite: ["e7"] }], changed: true, note: null });

    expect(rewrite("Fabia wants to ship Friday.")).toStrictEqual([
      '"Fabia wants to ship Friday." credits Fabia Rossi from e7, but that voice is only a guess. Write "probably Fabia Rossi" in this sentence.',
    ]);
    expect(rewrite("Probably Fabia wants to ship Friday.")).toStrictEqual([]);
  });
});
