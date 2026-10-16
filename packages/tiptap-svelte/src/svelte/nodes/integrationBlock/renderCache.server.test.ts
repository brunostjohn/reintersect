import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { DEPLOY_TREE } from "#svelte/nodes/integrationBlock/stories/storyBlocks.ts";
import { renderBlockUiTree } from "./renderCache.ts";

describe("renderBlockUiTree", () => {
  it("builds a tree's render config once, so a row that scrolls back in reuses it", () => {
    const first = renderBlockUiTree(DEPLOY_TREE);

    expect(Option.isSome(first)).toBe(true);
    expect(renderBlockUiTree(DEPLOY_TREE)).toBe(first);
  });

  it("builds a new config when a re-render brings a new tree", () => {
    const first = renderBlockUiTree(DEPLOY_TREE);

    expect(renderBlockUiTree(structuredClone(DEPLOY_TREE))).not.toBe(first);
  });

  it("renders nothing for a tree it cannot read", () => {
    expect(renderBlockUiTree("not a tree")).toEqual(Option.none());
  });
});
