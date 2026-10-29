import type { StoryOp } from "#stories/write/contract";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addHistory,
  evidenceChart,
  foldHistory,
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
  submitted,
  words,
} from "#stories/write/testFixtures";
import { shapeProblems } from "./shape.ts";

const summary = (
  problems: ReadonlyArray<{ readonly kind: string; readonly opIndex: number | null }>,
) => Array.map(problems, ({ kind, opIndex }) => [opIndex, kind]);

const check = (ops: ReadonlyArray<StoryOp>, text?: string) =>
  summary(shapeProblems(submitted(ops, text), indexed(...ops)));

const one = sentence("The launch moved to Friday.", "e1");

describe("shapeProblems", () => {
  it("accepts ops inside every bound", () => {
    expect(
      check([
        rewriteNow({ paragraphs: [paragraph(one, one), paragraph(one)] }),
        addHistory({ sentences: [one, one] }),
        foldHistory(["h1", "h2"]),
        reviseBlock("b1"),
        insertSection("title", { heading: null }),
        setStatus(),
        retitle(),
      ]),
    ).toStrictEqual([]);
  });

  it("lets SetStatus leave where it stands empty but never the evidence behind its phase", () => {
    expect(check([setStatus({ whereStands: null })])).toStrictEqual([]);
    expect(check([setStatus({ evidence: [] })])).toStrictEqual([[0, "shape"]]);
  });

  it("bounds a message run to 1 to 3 distinct messages and a real heading", () => {
    expect(
      check([
        insertMessageRun("title"),
        insertMessageRun("title", { messages: [] }),
        insertMessageRun("title", { messages: ["e1", "e2", "e3", "e4"] }),
        insertMessageRun("title", { messages: ["e6", "e6"] }),
        insertMessageRun("title", { heading: " " }),
      ]),
    ).toStrictEqual([
      [1, "shape"],
      [2, "shape"],
      [3, "shape"],
      [4, "shape"],
    ]);
  });

  it("keeps an update to 8 ops", () => {
    expect(check(Array.makeBy(9, () => addHistory()))).toStrictEqual([[8, "shape"]]);
  });

  it("bounds paragraphs and sentences per op", () => {
    expect(
      check([
        rewriteNow({ paragraphs: [paragraph(one), paragraph(one), paragraph(one)] }),
        rewriteNow({ paragraphs: [paragraph(one, one, one, one, one, one, one)] }),
        addHistory({ sentences: [one, one, one] }),
        foldHistory(["h1", "h1"]),
        reviseBlock("b1", { paragraphs: [] }),
        insertSection("title", { heading: " " }),
      ]),
    ).toStrictEqual([
      [0, "shape"],
      [1, "shape"],
      [2, "shape"],
      [3, "shape"],
      [4, "shape"],
      [5, "shape"],
    ]);
  });

  it("keeps where-it-stands and the summary to 20 words, and titles to 5 words and one emoji", () => {
    expect(
      check(
        [
          setStatus({ whereStands: sentence(words(21), "e2") }),
          retitle({ title: "The new mobile app launch plan", emoji: "\u{1F680}\u{1F4F1}" }),
        ],
        words(21),
      ),
    ).toStrictEqual([
      [0, "shape"],
      [1, "shape"],
      [1, "shape"],
      [null, "shape"],
    ]);
  });

  it("asks for one sentence per Sentence without tripping on abbreviations", () => {
    expect(
      check([
        addHistory({
          sentences: [sentence("The launch moved to Friday. The team agreed on Monday.", "e1")],
        }),
      ]),
    ).toStrictEqual([[0, "multipleSentences"]]);
    expect(
      check([
        addHistory({
          sentences: [sentence("The launch moved to Oct. 12 after the review.", "e1")],
        }),
        addHistory({ sentences: [sentence("Dr. Smith signed off on the plan.", "e1")] }),
      ]),
    ).toStrictEqual([]);
  });

  it("flags an empty sentence", () => {
    expect(check([addHistory({ sentences: [sentence(" ", "e1")] })])).toStrictEqual([[0, "shape"]]);
  });

  it("bounds chart titles and evidence points", () => {
    const points = (count: number) =>
      Array.makeBy(count, (index) => ({ label: `Week ${index + 1}`, value: index }));

    expect(
      check([
        insertChart("title"),
        insertChart("title", { data: evidenceChart(points(12), "e1") }),
      ]),
    ).toStrictEqual([]);
    expect(
      check([
        insertChart("title", { data: evidenceChart(points(1), "e1") }),
        insertChart("title", { data: evidenceChart(points(13), "e1") }),
        insertChart("title", {
          data: evidenceChart(
            [
              { label: "Week 1", value: 1 },
              { label: "week 1 ", value: 2 },
            ],
            "e1",
          ),
        }),
        insertChart("title", { title: sentence(words(9), "e1") }),
      ]),
    ).toStrictEqual([
      [0, "shape"],
      [1, "shape"],
      [2, "shape"],
      [3, "shape"],
    ]);
  });
});
