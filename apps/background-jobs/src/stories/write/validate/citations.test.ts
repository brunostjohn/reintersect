import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addHistory,
  CIRCLE_GATE,
  DEFAULT_EVIDENCE,
  evidence,
  evidenceChart,
  evidenceMap,
  gatePass,
  indexed,
  insertChart,
  OTHER_GATE,
  PAIR_GATE,
  passContext,
  reviseBlock,
  sentence,
} from "#stories/write/testFixtures";
import { citationProblems } from "./citations.ts";

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("citationProblems", () => {
  it("accepts sentences citing covered evidence and anchors", () => {
    const ops = indexed(addHistory({ sentences: [sentence("The launch moved.", "e1", "a1")] }));

    expect(citationProblems(passContext(), ops)).toStrictEqual([]);
  });

  it("needs at least one cite on every sentence", () => {
    const problems = citationProblems(
      passContext(),
      indexed(addHistory({ sentences: [sentence("The launch moved.")] })),
    );

    expect(kinds(problems)).toStrictEqual(["uncited"]);
    expect(problems[0]?.opIndex).toBe(0);
  });

  it("rejects keys that aren't in the evidence table, including raw source ids", () => {
    const problems = citationProblems(
      passContext(),
      indexed(addHistory({ sentences: [sentence("The launch moved.", "msg:post_1")] })),
    );

    expect(kinds(problems)).toStrictEqual(["unknownCite"]);
    expect(problems[0]?.message).toContain("msg:post_1");
  });

  it("rejects gated evidence the audience pass doesn't cover", () => {
    const problems = citationProblems(
      passContext(),
      indexed(addHistory({ sentences: [sentence("The circle agreed.", "e4")] })),
    );

    expect(kinds(problems)).toStrictEqual(["uncoveredCite"]);
  });

  it("lets a gate pass cite its gate and narrower covered material, but nothing else", () => {
    const ctx = passContext({
      pass: gatePass,
      covered: (gate) => gate === null || gate === CIRCLE_GATE || gate === PAIR_GATE,
      evidence: evidenceMap([
        ...DEFAULT_EVIDENCE,
        evidence("e6", { gate: PAIR_GATE }),
        evidence("e7", { gate: OTHER_GATE }),
      ]),
    });

    expect(
      citationProblems(
        ctx,
        indexed(addHistory({ sentences: [sentence("The circle agreed.", "e4", "e6", "e1")] })),
      ),
    ).toStrictEqual([]);
    expect(
      kinds(
        citationProblems(
          ctx,
          indexed(addHistory({ sentences: [sentence("Another circle objected.", "e7")] })),
        ),
      ),
    ).toStrictEqual(["uncoveredCite"]);
  });

  it("checks contradicting evidence keys too, once per key", () => {
    const problems = citationProblems(
      passContext(),
      indexed(
        reviseBlock("b1", {
          paragraphs: [{ sentences: [sentence("One.", "e99"), sentence("Two.", "e99")] }],
          contradictingEvidence: ["e99", "e4"],
        }),
      ),
    );

    expect(kinds(problems)).toStrictEqual(["unknownCite", "uncoveredCite"]);
  });

  it("needs an evidence chart to cite covered entries", () => {
    const points = [
      { label: "Week 1", value: 1 },
      { label: "Week 2", value: 2 },
    ];

    expect(
      kinds(
        citationProblems(
          passContext(),
          indexed(insertChart("title", { data: evidenceChart(points) })),
        ),
      ),
    ).toStrictEqual(["uncited"]);
    expect(
      kinds(
        citationProblems(
          passContext(),
          indexed(insertChart("title", { data: evidenceChart(points, "e4") })),
        ),
      ),
    ).toStrictEqual(["uncoveredCite"]);
  });
});
