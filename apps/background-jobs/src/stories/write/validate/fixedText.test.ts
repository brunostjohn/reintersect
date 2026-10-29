import type { StoryReadResult } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array } from "effect";
import {
  block,
  CIRCLE_GATE,
  foldHistory,
  gatePass,
  indexed,
  OTHER_GATE,
  passContext,
  reviseBlock,
  rewriteNow,
  sentence,
  paragraph as storyParagraph,
} from "#stories/write/testFixtures";
import { fixedTextProblems } from "./fixedText.ts";

const HIDDEN: StoryNodeJson = {
  type: STORY_NODE.hiddenInline,
  attrs: { id: "abcdefghijklmnopqrstuv" },
};

const readOf = (...nodes: ReadonlyArray<StoryNodeJson>): StoryReadResult => ({
  doc: storyDocJson("Launch", ...nodes),
  blocks: [],
  coreSeq: 1,
});

const ctx = passContext({
  read: readOf(paragraph("p1", text("We ship Friday"), HIDDEN, text(" to the client."))),
  blocks: [block("p1"), block("p2")],
});

const revised = (...texts: ReadonlyArray<ReadonlyArray<string>>) =>
  reviseBlock("p1", {
    paragraphs: Array.map(texts, (paragraphTexts) =>
      storyParagraph(...Array.map(paragraphTexts, (value) => sentence(value, "e1"))),
    ),
  });

const messages = (problems: ReturnType<typeof fixedTextProblems>) =>
  Array.map(problems, ({ kind, message }) => [kind, message]);

describe("fixedTextProblems", () => {
  it("accepts a revision that keeps the marker in one paragraph", () => {
    expect(
      fixedTextProblems(ctx, indexed(revised(["We plan to ship Friday⟪1⟫ for the client."]))),
    ).toStrictEqual([]);
  });

  it("asks for one paragraph and for the marker the revision dropped", () => {
    expect(
      messages(fixedTextProblems(ctx, indexed(revised(["We ship Friday."], ["More text."])))),
    ).toStrictEqual([
      [
        "fixedText",
        "ops[0] ReviseBlock: p1 holds text you can't change, so revise it as exactly one paragraph.",
      ],
      [
        "fixedText",
        "ops[0] ReviseBlock: keep ⟪1⟫ in your sentences, each exactly once and in this order, and write no other marker.",
      ],
    ]);
  });

  it("numbers markers across every listed block and checks RewriteNow keeps each block together", () => {
    const nowCtx = passContext({
      read: readOf(
        paragraph("n1", text("One"), HIDDEN, text(".")),
        paragraph("n2", text("Two"), gated(" for Design", CIRCLE_GATE), text(".")),
      ),
      blocks: [block("n1", { region: "now" }), block("n2", { region: "now" })],
    });
    const rewrite = (...texts: ReadonlyArray<string>) =>
      rewriteNow({
        paragraphs: Array.map(texts, (value) => storyParagraph(sentence(value, "e1"))),
      });

    expect(fixedTextProblems(nowCtx, indexed(rewrite("One⟪1⟫.", "Two⟪2⟫.")))).toStrictEqual([]);
    expect(
      messages(fixedTextProblems(nowCtx, indexed(rewrite("One⟪1⟫ and two⟪2⟫.")))),
    ).toStrictEqual([
      [
        "fixedText",
        "ops[0] RewriteNow: write the markers of each block together in one paragraph, and the markers of different blocks in different paragraphs.",
      ],
    ]);
    expect(messages(fixedTextProblems(nowCtx, indexed(rewrite("One.", "Two⟪2⟫."))))).toStrictEqual([
      [
        "fixedText",
        "ops[0] RewriteNow: keep ⟪1⟫, ⟪2⟫ in your sentences, each exactly once and in this order, and write no other marker.",
      ],
    ]);
  });

  it("lets FoldHistory fold at most one entry holding text it can't change", () => {
    const historyCtx = passContext({
      read: readOf(
        paragraph("h1", text("Started"), HIDDEN, text(".")),
        paragraph("h2", text("Grew"), gated(" for Design", CIRCLE_GATE), text(".")),
        paragraph("h3", text("Shipped.")),
      ),
      blocks: [
        block("h1", { region: "history" }),
        block("h2", { region: "history" }),
        block("h3", { region: "history" }),
      ],
    });
    const fold = (blockIds: ReadonlyArray<string>, value: string) =>
      foldHistory(blockIds, { sentences: [sentence(value, "a1")] });

    expect(
      fixedTextProblems(historyCtx, indexed(fold(["h2", "h3"], "Grew⟪2⟫ and shipped."))),
    ).toStrictEqual([]);
    expect(
      messages(fixedTextProblems(historyCtx, indexed(fold(["h1", "h2"], "Started⟪1⟫, grew⟪2⟫.")))),
    ).toStrictEqual([
      [
        "fixedText",
        "ops[0] FoldHistory: h1, h2 hold text you can't change, so fold at most one of them.",
      ],
    ]);
  });

  it("refuses markers anywhere else", () => {
    expect(
      messages(
        fixedTextProblems(
          ctx,
          indexed(
            rewriteNow({ paragraphs: [storyParagraph(sentence("Now ⟪1⟫ ships.", "e1"))] }),
            reviseBlock("p2", { paragraphs: [storyParagraph(sentence("Plain ⟪1⟫.", "e1"))] }),
          ),
        ),
      ),
    ).toStrictEqual([
      [
        "fixedText",
        "ops[0] RewriteNow: write no marker such as ⟪1⟫ here, because only an op that rewrites a block <fixed_text> lists keeps markers.",
      ],
      [
        "fixedText",
        "ops[1] ReviseBlock: write no marker such as ⟪1⟫ here, because only an op that rewrites a block <fixed_text> lists keeps markers.",
      ],
    ]);
  });

  it("asks the writer to leave a section holding text it can't change", () => {
    const sectionCtx = passContext({
      pass: gatePass,
      read: readOf(
        privateSection(
          { blockId: "s1", gate: CIRCLE_GATE },
          paragraph("s1p", text("Ours. "), gated("Theirs.", OTHER_GATE)),
        ),
      ),
      blocks: [block("s1", { kind: STORY_NODE.privateSection, gate: CIRCLE_GATE })],
    });

    expect(messages(fixedTextProblems(sectionCtx, indexed(reviseBlock("s1"))))).toStrictEqual([
      ["fixedText", "ops[0] ReviseBlock: s1 holds text you can't change, so leave it as it is."],
    ]);
  });
});
