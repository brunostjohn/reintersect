import type { ChatStep } from "./chatBlocks";
import { describe, expect, it } from "vitest";
import { chatBlocks } from "./chatBlocks";

const step = (title: string, count = 1) =>
  ({ _tag: "step", title, icon: "search", count }) satisfies ChatStep;

const text = (markdown: string) => ({ _tag: "text", markdown }) as const;

describe("chatBlocks", () => {
  it("returns no blocks for an answer with no parts", () => {
    expect(chatBlocks([])).toEqual([]);
  });

  it("joins consecutive steps into one run and keeps text parts in order between them", () => {
    const blocks = chatBlocks([
      step("Searched Reintersect", 2),
      step("Read files"),
      text("First answer"),
      text("Second answer"),
      step("Ran a command"),
    ]);

    expect(blocks).toEqual([
      {
        _tag: "steps",
        steps: [step("Searched Reintersect", 2), step("Read files")],
        total: 3,
        collapsed: false,
      },
      text("First answer"),
      text("Second answer"),
      { _tag: "steps", steps: [step("Ran a command")], total: 1, collapsed: false },
    ]);
  });

  it("keeps a run of three steps inline and collapses a run of four", () => {
    const three = chatBlocks([step("One"), step("Two"), step("Three")]);
    const four = chatBlocks([step("One"), step("Two"), step("Three"), step("Four", 3)]);

    expect(three).toMatchObject([{ _tag: "steps", collapsed: false, total: 3 }]);
    expect(four).toMatchObject([{ _tag: "steps", collapsed: true, total: 6 }]);
  });
});
