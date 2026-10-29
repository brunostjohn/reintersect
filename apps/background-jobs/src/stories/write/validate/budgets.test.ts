import type { StoryBlockView } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, DateTime } from "effect";
import {
  addGatedNowSentence,
  addHistory,
  block,
  CIRCLE_GATE,
  chartBlock,
  foldHistory,
  gatePass,
  indexed,
  insertChart,
  insertSection,
  NOW,
  paragraph,
  passContext,
  reviseBlock,
  rewriteNow,
  sentence,
  titleBlock,
  words,
} from "#stories/write/testFixtures";
import { budgetProblems } from "./budgets.ts";

const prose = (count: number) => [{ text: words(count), cites: ["a1"] }];

const said = (count: number) => sentence(words(count), "e1");

const summary = (
  problems: ReadonlyArray<{ readonly kind: string; readonly opIndex: number | null }>,
) => Array.map(problems, ({ kind, opIndex }) => [opIndex, kind]);

const historyEntries = (count: number) =>
  Array.makeBy(count, (index) => block(`h${index}`, { region: "history", sentences: prose(3) }));

const withBlocks = (blocks: ReadonlyArray<StoryBlockView>) =>
  passContext({ blocks: [titleBlock, ...blocks] });

describe("budgetProblems: Now", () => {
  const ctx = withBlocks([block("n1", { region: "now", sentences: prose(80) })]);

  it("accepts a Now of exactly 80 words and flags 81", () => {
    expect(
      budgetProblems(ctx, indexed(rewriteNow({ paragraphs: [paragraph(said(80))] }))),
    ).toStrictEqual([]);
    expect(
      summary(budgetProblems(ctx, indexed(rewriteNow({ paragraphs: [paragraph(said(81))] })))),
    ).toStrictEqual([[0, "nowBudget"]]);
  });

  it("leaves an over-budget Now alone when the update doesn't write it", () => {
    const longNow = withBlocks([block("n1", { region: "now", sentences: prose(90) })]);

    expect(budgetProblems(longNow, indexed(addHistory()))).toStrictEqual([]);
  });

  it("counts only writer-owned Now words", () => {
    const personNow = withBlocks([
      block("np", { region: "now", owner: "person", sentences: prose(100) }),
    ]);

    expect(budgetProblems(personNow, indexed(rewriteNow()))).toStrictEqual([]);
  });

  it("allows 3 gated Now sentences of up to 25 words", () => {
    const gated = (count: number) =>
      passContext({
        pass: gatePass,
        blocks: Array.makeBy(count, (index) =>
          block(`g${index}`, {
            region: "now",
            gate: CIRCLE_GATE,
            kind: "gatedSentence",
            sentences: prose(5),
          }),
        ),
      });
    const adding = (count: number) =>
      indexed(addGatedNowSentence({ sentence: sentence(words(count), "e4") }));

    expect(budgetProblems(gated(2), adding(25))).toStrictEqual([]);
    expect(summary(budgetProblems(gated(3), adding(5)))).toStrictEqual([[0, "gatedNowBudget"]]);
    expect(summary(budgetProblems(gated(0), adding(26)))).toStrictEqual([[0, "gatedNowBudget"]]);
  });
});

describe("budgetProblems: History", () => {
  it("lets History reach exactly 10 entries", () => {
    expect(budgetProblems(withBlocks(historyEntries(9)), indexed(addHistory()))).toStrictEqual([]);
  });

  it("needs a FoldHistory to add an entry at 10", () => {
    const full = withBlocks(historyEntries(10));

    expect(summary(budgetProblems(full, indexed(addHistory())))).toStrictEqual([
      [0, "historyFull"],
    ]);
    expect(
      budgetProblems(
        full,
        indexed(
          addHistory({ sentences: [said(3)] }),
          foldHistory(["h0", "h1"], { sentences: [said(3)] }),
        ),
      ),
    ).toStrictEqual([]);
  });

  it("keeps each History entry to 30 words", () => {
    const ctx = withBlocks(historyEntries(1));

    expect(budgetProblems(ctx, indexed(addHistory({ sentences: [said(30)] })))).toStrictEqual([]);
    expect(
      summary(budgetProblems(ctx, indexed(addHistory({ sentences: [said(31)] })))),
    ).toStrictEqual([[0, "historyBudget"]]);
  });
});

describe("budgetProblems: sections", () => {
  const ctx = withBlocks([
    block("hd", { kind: "heading", sentences: [{ text: "Pricing", cites: [] }] }),
    block("p1", { sentences: prose(100) }),
    block("pp", { owner: "person", sentences: prose(50) }),
  ]);

  it("keeps a writer section, heading included, to 120 words", () => {
    expect(
      budgetProblems(ctx, indexed(reviseBlock("p1", { paragraphs: [paragraph(said(119))] }))),
    ).toStrictEqual([]);
    expect(
      summary(
        budgetProblems(ctx, indexed(reviseBlock("p1", { paragraphs: [paragraph(said(120))] }))),
      ),
    ).toStrictEqual([[0, "sectionBudget"]]);
  });
});

describe("budgetProblems: total and growth", () => {
  const body = (count: number) => block("p1", { sentences: prose(count) });

  const section = (count: number) =>
    insertSection("p1", { heading: "Plans", paragraphs: [paragraph(said(count))] });

  it("lets an update add exactly 60 writer words and flags 61", () => {
    const ctx = withBlocks([body(100)]);

    expect(budgetProblems(ctx, indexed(section(59)))).toStrictEqual([]);
    expect(summary(budgetProblems(ctx, indexed(section(60))))).toStrictEqual([[0, "growthBudget"]]);
  });

  it("lets a story created less than 7 days ago ramp up to the budget", () => {
    const young = passContext({
      blocks: [titleBlock, body(100)],
      storyCreatedAt: DateTime.subtract(NOW, { days: 3 }),
    });

    expect(budgetProblems(young, indexed(section(100)))).toStrictEqual([]);
  });

  it("keys the ramp on when the story was created, not on its oldest source", () => {
    const backfilled = passContext({
      blocks: [titleBlock, body(100)],
      storyStartedAt: DateTime.subtract(NOW, { days: 90 }),
      storyCreatedAt: DateTime.subtract(NOW, { days: 1 }),
    });
    const settled = passContext({
      blocks: [titleBlock, body(100)],
      storyStartedAt: DateTime.subtract(NOW, { days: 3 }),
      storyCreatedAt: DateTime.subtract(NOW, { days: 30 }),
    });

    expect(budgetProblems(backfilled, indexed(section(100)))).toStrictEqual([]);
    expect(summary(budgetProblems(settled, indexed(section(100))))).toStrictEqual([
      [0, "growthBudget"],
    ]);
  });

  it("caps even a young story at 450 writer words", () => {
    const young = passContext({
      blocks: [titleBlock, body(400)],
      storyCreatedAt: DateTime.subtract(NOW, { days: 3 }),
    });

    expect(summary(budgetProblems(young, indexed(section(59))))).toStrictEqual([
      [0, "totalBudget"],
    ]);
  });

  it("allows no net growth once the story is at budget", () => {
    const atBudget = withBlocks([
      body(420),
      block("h1", { region: "history", sentences: prose(30) }),
    ]);

    expect(
      budgetProblems(
        atBudget,
        indexed(
          reviseBlock("h1", { paragraphs: [paragraph(said(27))] }),
          addHistory({ sentences: [said(3)] }),
        ),
      ),
    ).toStrictEqual([]);
    expect(
      summary(budgetProblems(atBudget, indexed(addHistory({ sentences: [said(3)] })))),
    ).toStrictEqual([[0, "totalBudget"]]);
  });

  it("blames only the ops that grow the story", () => {
    const ctx = withBlocks([body(100)]);

    expect(
      summary(
        budgetProblems(
          ctx,
          indexed(reviseBlock("p1", { paragraphs: [paragraph(said(90))] }), section(79)),
        ),
      ),
    ).toStrictEqual([[1, "growthBudget"]]);
  });
});

describe("budgetProblems: charts", () => {
  const charts = (count: number, owner: "writer" | "person" = "writer") =>
    withBlocks(Array.makeBy(count, (index) => chartBlock(`c${index}`, { owner })));

  it("allows a third writer chart and flags a fourth", () => {
    expect(budgetProblems(charts(2), indexed(insertChart("title")))).toStrictEqual([]);
    expect(summary(budgetProblems(charts(3), indexed(insertChart("title"))))).toStrictEqual([
      [0, "chartBudget"],
    ]);
  });

  it("counts only writer-owned charts", () => {
    expect(budgetProblems(charts(3, "person"), indexed(insertChart("title")))).toStrictEqual([]);
  });
});

describe("budgetProblems: private words per reader set", () => {
  const privateSection = (blockId: string, count: number, owner: "writer" | "person") =>
    block(blockId, {
      gate: CIRCLE_GATE,
      kind: "privateSection",
      owner,
      sentences: [{ text: words(count), cites: ["e4"] }],
    });
  const privateCtx = (personWords: number) =>
    passContext({
      pass: gatePass,
      covered: (gate) => gate === null || gate === CIRCLE_GATE,
      blocks: [
        titleBlock,
        privateSection("s1", 100, "writer"),
        privateSection("s2", 40, "writer"),
        privateSection("s3", personWords, "person"),
      ],
    });
  const gatedSentence = (count: number) =>
    addGatedNowSentence({ sentence: sentence(words(count), "e4") });

  it("refuses private growth past 150 words for the people a pass writes for", () => {
    expect(summary(budgetProblems(privateCtx(0), indexed(gatedSentence(20))))).toStrictEqual([
      [0, "privateBudget"],
    ]);
  });

  it("lets a pass add when it shortens its older private text in the same update", () => {
    expect(
      budgetProblems(
        privateCtx(0),
        indexed(
          reviseBlock("s1", { paragraphs: [paragraph(sentence(words(60), "e4"))] }),
          gatedSentence(20),
        ),
      ),
    ).toStrictEqual([]);
  });

  it("never counts private text a person wrote", () => {
    expect(budgetProblems(privateCtx(200), indexed(gatedSentence(5)))).toStrictEqual([]);
  });

  it("leaves the audience pass to the story-wide budgets", () => {
    expect(
      budgetProblems(
        passContext({ blocks: [titleBlock, privateSection("s1", 145, "writer")] }),
        indexed(addHistory({ sentences: [said(10)] })),
      ),
    ).toStrictEqual([]);
  });
});
