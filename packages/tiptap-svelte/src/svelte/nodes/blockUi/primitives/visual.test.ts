import { BLOCK_UI_SPACING_PX } from "@reintersect/tiptap/isomorphic/blockUiView";
import { describe, expect, it } from "vitest";
import { BLOCK_UI_SPACE_CLASS } from "./visual.ts";

const TAILWIND_STEP_PX = 4;

const ROLES = ["none", "tight", "flow", "group"] as const;

describe("block UI spacing classes", () => {
  it.each(ROLES)("gives %s exactly its view model gap", (role) => {
    expect(BLOCK_UI_SPACE_CLASS[role]).toBe(`mt-${BLOCK_UI_SPACING_PX[role] / TAILWIND_STEP_PX}`);
  });

  it("keeps the group gap at least twice the flow gap", () => {
    expect(BLOCK_UI_SPACING_PX.group).toBeGreaterThanOrEqual(BLOCK_UI_SPACING_PX.flow * 2);
  });
});
