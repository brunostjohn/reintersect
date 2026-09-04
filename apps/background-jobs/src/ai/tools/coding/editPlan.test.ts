import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { planEdits } from "./editPlan";

const content = ["const a = 1;", "const b = 2;", "const c = 3;", "export { a, b, c };"].join("\n");

describe("planEdits", () => {
  it("applies several unique replacements against the original content", () => {
    const planned = planEdits(content, [
      { oldText: "const c = 3;", newText: "const c = 30;" },
      { oldText: "const a = 1;", newText: "const a = 10;\nconst a2 = 11;" },
    ]);

    expect(planned).toStrictEqual(
      Either.right(
        [
          "const a = 10;",
          "const a2 = 11;",
          "const b = 2;",
          "const c = 30;",
          "export { a, b, c };",
        ].join("\n"),
      ),
    );
  });

  it("reports the index of a missing target", () => {
    expect(
      planEdits(content, [
        { oldText: "const b = 2;", newText: "const b = 20;" },
        { oldText: "const d = 4;", newText: "" },
      ]),
    ).toStrictEqual(Either.left({ _tag: "EditTargetNotFound", editIndex: 1 }));
  });

  it("reports every matching line range for an ambiguous target", () => {
    expect(planEdits(content, [{ oldText: "const ", newText: "let " }])).toStrictEqual(
      Either.left({
        _tag: "EditTargetAmbiguous",
        editIndex: 0,
        matchCount: 3,
        matchingLineRanges: [
          { startLine: 1, endLine: 1 },
          { startLine: 2, endLine: 2 },
          { startLine: 3, endLine: 3 },
        ],
      }),
    );
  });

  it("rejects targets whose ranges overlap", () => {
    expect(
      planEdits(content, [
        { oldText: "const a = 1;\nconst b", newText: "x" },
        { oldText: "b = 2;", newText: "y" },
      ]),
    ).toStrictEqual(
      Either.left({
        _tag: "EditTargetsOverlap",
        editIndex: 1,
        overlappingEditIndex: 0,
        matchingLineRanges: [
          { startLine: 1, endLine: 2 },
          { startLine: 2, endLine: 2 },
        ],
      }),
    );
  });

  it("stops scanning after enough occurrences to prove ambiguity", () => {
    const wide = "x".repeat(200_000);

    expect(planEdits(wide, [{ oldText: "x", newText: "y" }])).toMatchObject(
      Either.left({ _tag: "EditTargetAmbiguous", matchCount: 21 }),
    );
  });
});
