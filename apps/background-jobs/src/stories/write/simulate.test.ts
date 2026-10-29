import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { simulateOps, storyWordCount, writerWordCount } from "#stories/write/simulate";
import {
  addGatedNowSentence,
  addHistory,
  block,
  CIRCLE_GATE,
  deleteBlock,
  foldHistory,
  gatePass,
  indexed,
  insertChart,
  insertMessageRun,
  insertSection,
  paragraph,
  retitle,
  reviseBlock,
  rewriteNow,
  sentence,
  setStatus,
  titleBlock,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";

const audience = StoryPass.Audience();

const ids = (blocks: ReadonlyArray<{ readonly blockId: string }>) =>
  Array.map(blocks, ({ blockId }) => blockId);

describe("storyWordCount", () => {
  it("counts words with contractions and digits, ignoring punctuation", () => {
    expect(storyWordCount("Don't ship v2 on Friday.")).toBe(5);
    expect(storyWordCount("  ")).toBe(0);
  });
});

describe("writerWordCount", () => {
  it("counts writer-owned Now, History and body prose only", () => {
    expect(
      writerWordCount([
        titleBlock,
        block("b1", { sentences: [{ text: "One two three.", cites: [] }] }),
        block("b2", { owner: "person", sentences: [{ text: "Four five.", cites: [] }] }),
        block("l1", { region: "live", sentences: [{ text: "Six seven.", cites: [] }] }),
        block("h1", { region: "history", sentences: [{ text: "Eight.", cites: [] }] }),
      ]),
    ).toBe(4);
  });
});

describe("simulateOps", () => {
  const nowBlocks = [
    titleBlock,
    block("n1", { region: "now" }),
    block("n2", { region: "now", owner: "person" }),
    block("g1", { region: "now", gate: CIRCLE_GATE, kind: "gatedSentence" }),
    block("h1", { region: "history" }),
  ];

  it("replaces the writer's ungated Now and keeps person Now blocks and gated sentences", () => {
    const simulated = simulateOps({
      blocks: nowBlocks,
      ops: indexed(
        rewriteNow({
          paragraphs: [paragraph(sentence("First.", "e1")), paragraph(sentence("Second.", "e1"))],
        }),
      ),
      pass: audience,
    });

    expect(ids(simulated)).toStrictEqual(["title", "new:0:0", "new:0:1", "n2", "g1", "h1"]);
    expect(Array.map(simulated, ({ writtenBy }) => writtenBy)).toStrictEqual([
      Option.none(),
      Option.some(0),
      Option.some(0),
      Option.none(),
      Option.none(),
      Option.none(),
    ]);
  });

  it("adds a gated Now sentence after the last Now block with the pass gate", () => {
    const simulated = simulateOps({
      blocks: nowBlocks,
      ops: indexed(addGatedNowSentence()),
      pass: gatePass,
    });

    expect(ids(simulated)).toStrictEqual(["title", "n1", "n2", "g1", "new:0:0", "h1"]);
    expect(simulated[4]).toMatchObject({
      region: "now",
      gate: CIRCLE_GATE,
      kind: "gatedSentence",
      owner: "writer",
    });
  });

  it("appends History entries, wrapped as a private section in a gate pass", () => {
    const blocks = [block("n1", { region: "now" }), block("h1", { region: "history" })];
    const simulated = simulateOps({ blocks, ops: indexed(addHistory()), pass: gatePass });

    expect(ids(simulated)).toStrictEqual(["n1", "h1", "new:0:0"]);
    expect(simulated[2]).toMatchObject({
      region: "history",
      gate: CIRCLE_GATE,
      kind: "privateSection",
    });
  });

  it("folds History entries into one at the first entry's place", () => {
    const blocks = [
      block("h1", { region: "history" }),
      block("h2", { region: "history" }),
      block("h3", { region: "history" }),
    ];
    const simulated = simulateOps({
      blocks,
      ops: indexed(foldHistory(["h3", "h1"])),
      pass: audience,
    });

    expect(ids(simulated)).toStrictEqual(["new:0:0", "h2"]);
    expect(simulated[0]?.sentences).toStrictEqual([
      { text: "The team planned the launch.", cites: ["a1"] },
    ]);
  });

  it("inserts a heading and paragraphs in an audience pass and one private section in a gate pass", () => {
    const blocks = [titleBlock, block("b1")];
    const section = insertSection("title", {
      heading: "Pricing",
      paragraphs: [paragraph(sentence("Plans start at ten dollars.", "e1"))],
    });

    const open = simulateOps({ blocks, ops: indexed(section), pass: audience });
    const gated = simulateOps({ blocks, ops: indexed(section), pass: gatePass });

    expect(Array.map(open, ({ blockId, kind }) => [blockId, kind])).toStrictEqual([
      ["title", "storyTitle"],
      ["new:0:0", "heading"],
      ["new:0:1", "paragraph"],
      ["b1", "paragraph"],
    ]);
    expect(ids(gated)).toStrictEqual(["title", "new:0:0", "b1"]);
    expect(gated[1]).toMatchObject({
      kind: "privateSection",
      gate: CIRCLE_GATE,
      sentences: [
        { text: "Pricing", cites: [] },
        { text: "Plans start at ten dollars.", cites: ["e1"] },
      ],
    });
  });

  it("revises a block in place, deletes blocks, retitles the title block and ignores SetStatus", () => {
    const blocks = [titleBlock, block("b1"), block("b2")];
    const simulated = simulateOps({
      blocks,
      ops: indexed(reviseBlock("b1"), deleteBlock("b2"), retitle(), setStatus()),
      pass: audience,
    });

    expect(ids(simulated)).toStrictEqual(["title", "b1"]);
    expect(simulated[0]).toMatchObject({
      sentences: [{ text: "Mobile launch", cites: [] }],
      writtenBy: Option.some(2),
    });
    expect(simulated[1]).toMatchObject({
      sentences: [{ text: "The launch moved to Friday.", cites: ["e1"] }],
      writtenBy: Option.some(0),
    });
  });

  it("inserts a writer-owned chart block whose only words are its title", () => {
    const blocks = [titleBlock, block("b1")];
    const simulated = simulateOps({ blocks, ops: indexed(insertChart("b1")), pass: audience });

    expect(ids(simulated)).toStrictEqual(["title", "b1", "new:0:0"]);
    expect(simulated[2]).toMatchObject({
      region: "body",
      kind: "storyChart",
      owner: "writer",
      gate: null,
      sentences: [{ text: "Story activity by week.", cites: ["e1"] }],
      writtenBy: Option.some(0),
    });
    expect(writerWordCount(simulated)).toBe(10);
  });

  it("inserts a run's narration as writer words and the quoted messages as none", () => {
    const blocks = [titleBlock, block("b1")];
    const simulated = simulateOps({
      blocks,
      ops: indexed(insertMessageRun("b1", { heading: "Timing" })),
      pass: audience,
    });

    expect(ids(simulated)).toStrictEqual(["title", "b1", "new:0:0", "new:0:1", "new:0:2"]);
    expect(Array.map(simulated, ({ kind }) => kind)).toStrictEqual([
      "storyTitle",
      "paragraph",
      "heading",
      "paragraph",
      "messageRun",
    ]);
    expect(writerWordCount(simulated)).toBe(6 + 1 + 7);
  });
});
