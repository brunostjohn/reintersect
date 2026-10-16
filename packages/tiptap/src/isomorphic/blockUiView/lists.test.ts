import { describe, expect, it } from "vitest";
import { LIST_GRID, LIST_STACK_BELOW_PX } from "./lists.ts";
import { BLOCK_UI_SPACING_PX } from "./spacing.ts";

describe("LIST_GRID", () => {
  it("spaces list rows with the tight gap and steps with the flow gap", () => {
    expect(LIST_GRID.items.rowGapPx).toBe(BLOCK_UI_SPACING_PX.tight);
    expect(LIST_GRID.facts.rowGapPx).toBe(BLOCK_UI_SPACING_PX.tight);
    expect(LIST_GRID.steps.rowGapPx).toBe(BLOCK_UI_SPACING_PX.flow);
  });

  it("keeps the fact label column readable before the list stacks", () => {
    expect(LIST_GRID.facts.labelMinPx).toBeLessThan(
      LIST_STACK_BELOW_PX * LIST_GRID.facts.labelMaxFraction,
    );
    expect(LIST_GRID.items.trailingMaxFraction).toBeLessThan(0.5);
  });
});
