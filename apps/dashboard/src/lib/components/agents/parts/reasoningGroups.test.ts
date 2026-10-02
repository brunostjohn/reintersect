import type { ChainRow } from "./reasoningGroups";
import type { ChainPart, IndexedChainPart, PartByType } from "./types";
import { REASONING_TEXT } from "@reintersect/database/agentFixtures";
import { describe, expect, it } from "vitest";
import { groupCodingChainParts } from "./chainGroups";
import { reasoningPreviewFixture } from "./reasoningFixtures";
import {
  groupHeadedReasoning,
  reasoningGroupExpandable,
  reasoningGroupLines,
  reasoningGroupTitle,
  reasoningRunDetail,
} from "./reasoningGroups";

const chainPart = (value: unknown) => value as ChainPart;

const reasoningPart = (
  text: string,
  state: "streaming" | "done" = "done",
): PartByType<"reasoning"> => ({ type: "reasoning", state, text });

const reasoning = (text: string, state: "streaming" | "done" = "done") =>
  chainPart(reasoningPart(text, state));

const preview = (text: string, state: "streaming" | "done" = "done") =>
  reasoningPreviewFixture(reasoningPart(text, state));

const read = (path: string) =>
  chainPart({
    type: "tool-ReadFile",
    state: "output-available",
    toolCallId: `read-${path}`,
    input: { path },
  });

const todos = () =>
  chainPart({
    type: "tool-SetTodos",
    state: "output-available",
    toolCallId: "todos-1",
    input: { todos: [] },
  });

const indexed = (parts: ChainPart[]): IndexedChainPart[] =>
  parts.map((part, partIndex) => ({ part, partIndex }));

const rows = (parts: ChainPart[]) => groupHeadedReasoning(groupCodingChainParts(indexed(parts)));

const kinds = (parts: ChainPart[]) => rows(parts).map(({ kind }) => kind);

const group = (parts: ChainPart[]) => {
  const [first] = rows(parts);

  if (first?.kind !== "reasoning")
    throw new Error(`expected a reasoning group, got ${first?.kind}`);

  return first;
};

const reasoningRun = (parts: ChainPart[]) => {
  const [first] = rows(parts);

  if (first?.kind !== "reasoningRun")
    throw new Error(`expected a reasoning run, got ${first?.kind}`);

  return first;
};

const shapeOf = (row: ChainRow) =>
  row.kind === "part"
    ? { kind: row.kind, partIndexes: [row.partIndex] }
    : { kind: row.kind, partIndexes: row.parts.map(({ partIndex }) => partIndex) };

describe("groupHeadedReasoning", () => {
  it("gives a lone heading its own group so one thought still reads as a group", () => {
    const item = group([reasoning("**Planning**")]);

    expect(item.partIndex).toBe(0);
    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0]);
  });

  it("folds adjacent headings into one row keyed by the first", () => {
    const item = group([reasoning("**Planning**"), reasoning("**Checking the token ramp**")]);

    expect(item.partIndex).toBe(0);
    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
  });

  it("keeps a summary that has a body in the run", () => {
    const item = group([reasoning("**Planning**"), reasoning("**Details**\n\nA body.")]);

    expect(item.parts).toHaveLength(2);
  });

  it("lets a heading that is still streaming join the run", () => {
    const item = group([reasoning("**Planning**"), reasoning("**Checking the token", "streaming")]);

    expect(item.parts).toHaveLength(2);
  });

  it("keeps the empty part Codex opens next to the heading it will carry", () => {
    const item = group([reasoning("**Planning**"), reasoning("", "streaming")]);

    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
  });

  it("opens a group on an empty streaming part that has no heading yet", () => {
    const item = group([reasoning("\n", "streaming")]);

    expect(item.parts).toHaveLength(1);
    expect(reasoningGroupTitle(item.parts)).toEqual({ text: "Thinking…", changeKey: "0-pending" });
  });

  it("splits the run at a headingless thought", () => {
    expect(
      kinds([reasoning("**Planning**"), reasoning("Plain prose."), reasoning("**Regrouping**")]),
    ).toEqual(["reasoning", "reasoningRun", "reasoning"]);
  });

  it("splits the run at a tool call", () => {
    expect(kinds([reasoning("**Planning**"), todos(), reasoning("**Regrouping**")])).toEqual([
      "reasoning",
      "part",
      "reasoning",
    ]);
  });

  it("composes with the coding groups", () => {
    expect(
      kinds([
        reasoning("**Planning**"),
        reasoning("**Regrouping**"),
        read("a.ts"),
        read("b.ts"),
        reasoning("Plain prose."),
      ]),
    ).toEqual(["reasoning", "reads", "reasoningRun"]);
  });
});

describe("headingless runs", () => {
  it("folds adjacent headingless thoughts into one run keyed by the first", () => {
    const item = reasoningRun([reasoning("First pass."), reasoning("Second pass.")]);

    expect(item.partIndex).toBe(0);
    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
  });

  it("keeps the empty part that opens after a headingless thought in its run", () => {
    const item = reasoningRun([reasoning("First pass."), reasoning("", "streaming")]);

    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1]);
  });

  it("lets a run that has written nothing yet open a heading group", () => {
    const item = group([reasoning(""), reasoning("", "streaming"), reasoning("**Planning**")]);

    expect(item.parts.map(({ partIndex }) => partIndex)).toEqual([0, 1, 2]);
  });

  it("never folds a heading into a run", () => {
    expect(
      rows([reasoning("First pass."), reasoning("**Planning**"), reasoning("Second pass.")]).map(
        shapeOf,
      ),
    ).toEqual([
      { kind: "reasoningRun", partIndexes: [0] },
      { kind: "reasoning", partIndexes: [1] },
      { kind: "reasoningRun", partIndexes: [2] },
    ]);
  });

  it("splits a run at a tool call", () => {
    expect(kinds([reasoning("First pass."), todos(), reasoning("Second pass.")])).toEqual([
      "reasoningRun",
      "part",
      "reasoningRun",
    ]);
  });
});

describe("grouping previews", () => {
  const SHAPES = Object.values(REASONING_TEXT);

  const SEQUENCES: ReadonlyArray<ReadonlyArray<readonly [string, "streaming" | "done"]>> = [
    SHAPES.map((text) => [text, "done"] as const),
    SHAPES.map((text) => [text, "streaming"] as const),
    SHAPES.flatMap((text) => [[text, "done"] as const, [text, "streaming"] as const]),
    [
      ["", "done"],
      ["", "streaming"],
      [REASONING_TEXT.closedHeadingOnly, "done"],
      [REASONING_TEXT.plainWithDetail, "done"],
      [REASONING_TEXT.plainNoDetail, "done"],
      ["", "streaming"],
    ],
  ];

  it.each(SEQUENCES.map((sequence, index) => ({ index, sequence })))(
    "groups sequence $index exactly like the full parts the previews came from",
    ({ sequence }) => {
      const full = sequence.map(([text, state]) => reasoning(text, state));
      const slim = sequence.map(([text, state]) => chainPart(preview(text, state)));
      const withTools = (parts: ChainPart[]) => [...parts.slice(0, 2), todos(), ...parts.slice(2)];

      expect(rows(slim).map(shapeOf)).toEqual(rows(full).map(shapeOf));
      expect(rows(withTools(slim)).map(shapeOf)).toEqual(rows(withTools(full)).map(shapeOf));
    },
  );

  it("titles a group of previews like the full parts", () => {
    const texts = ["**Planning**\n\nA body.", "**Checking the token ramp**"];
    const fullGroup = group(texts.map((text) => reasoning(text)));
    const slimGroup = group(texts.map((text) => chainPart(preview(text))));

    expect(reasoningGroupTitle(slimGroup.parts)).toEqual(reasoningGroupTitle(fullGroup.parts));
  });

  it("lays out only the headings a preview keeps", () => {
    const { parts } = group([
      chainPart(preview("**Planning**\n\nOne thought. Two thoughts.")),
      chainPart(preview("**Regrouping**")),
    ]);

    expect(reasoningGroupLines(parts)).toEqual([
      { key: "0-0", text: "Planning." },
      { key: "1-0", text: "Regrouping." },
    ]);
  });
});

describe("reasoningGroupExpandable", () => {
  it("expands a group whose previews hold a heading or a body", () => {
    expect(reasoningGroupExpandable(group([chainPart(preview("**Planning**"))]).parts)).toBe(true);
    expect(
      reasoningGroupExpandable(group([chainPart(preview("**Planning**\n\nA body."))]).parts),
    ).toBe(true);
  });

  it("keeps a group that has written nothing closed", () => {
    expect(reasoningGroupExpandable(group([chainPart(preview("", "streaming"))]).parts)).toBe(
      false,
    );
  });
});

describe("reasoningRunDetail", () => {
  it("joins the members of a run the way one merged thought reads", () => {
    expect(
      reasoningRunDetail([
        reasoningPart("  First pass.  "),
        reasoningPart(""),
        reasoningPart("Second pass.\nStill going."),
      ]),
    ).toBe("First pass.  \n\nSecond pass.\nStill going.");
  });

  it("holds back the heading of a lone headed member", () => {
    expect(reasoningRunDetail([reasoningPart("**Planning**\n\nA body.")])).toBe("A body.");
  });

  it("reads previews without a body as empty", () => {
    expect(reasoningRunDetail([preview("First pass."), preview("")])).toBe("");
  });
});

describe("reasoningGroupTitle", () => {
  it("holds the previous heading while the newest one is still streaming its stars", () => {
    const { parts } = group([
      reasoning("**Planning**"),
      reasoning("**Checking the token", "streaming"),
    ]);

    expect(reasoningGroupTitle(parts)).toEqual({ text: "Planning.", changeKey: "0-heading" });
  });

  it("moves to a heading the moment its closing stars land", () => {
    const { parts } = group([
      reasoning("**Planning**"),
      reasoning("**Checking the token ramp**", "streaming"),
    ]);

    expect(reasoningGroupTitle(parts)).toEqual({
      text: "Checking the token ramp…",
      changeKey: "1-heading",
    });
  });

  it("settles on the latest heading once it closes", () => {
    const { parts } = group([reasoning("**Planning**"), reasoning("**Checking the token ramp**")]);

    expect(reasoningGroupTitle(parts)).toEqual({
      text: "Checking the token ramp.",
      changeKey: "1-heading",
    });
  });

  it("holds the last heading while the next part is still empty", () => {
    const { parts } = group([
      reasoning("**Planning**"),
      reasoning("**Checking the token ramp**"),
      reasoning("", "streaming"),
    ]);

    expect(reasoningGroupTitle(parts)).toEqual({
      text: "Checking the token ramp.",
      changeKey: "1-heading",
    });
  });
});

describe("reasoningGroupLines", () => {
  it("lays each heading over the sentences of its own summary", () => {
    const { parts } = group([
      reasoning("**Planning**\n\nOne thought. Two thoughts."),
      reasoning("**Regrouping**"),
      reasoning("", "streaming"),
    ]);

    expect(reasoningGroupLines(parts)).toEqual([
      { key: "0-0", text: "Planning." },
      { key: "0-1", text: "One thought." },
      { key: "0-2", text: "Two thoughts." },
      { key: "1-0", text: "Regrouping." },
    ]);
  });
});
