import type { ChainPart, IndexedChainPart } from "./types";
import { describe, expect, it } from "vitest";
import { groupCodingChainParts } from "./chainGroups";
import { groupHeadedReasoning, reasoningGroupLines, reasoningGroupTitle } from "./reasoningGroups";

const chainPart = (value: unknown) => value as ChainPart;

const reasoning = (text: string, state: "streaming" | "done" = "done") =>
  chainPart({ type: "reasoning", state, text });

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
    ).toEqual(["reasoning", "part", "reasoning"]);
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
    ).toEqual(["reasoning", "reads", "part"]);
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
