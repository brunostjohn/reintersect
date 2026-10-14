import { describe, expect, it } from "vitest";
import {
  expandCollapsibleBlock,
  openCollapsibleBlock,
  useCollapsibleBlockState,
} from "./collapsibleBlockState.svelte";

describe("collapsible block state", () => {
  it("follows the automatic default until the block is opened for a call", () => {
    const cleanup = $effect.root(() => {
      const state = useCollapsibleBlockState(() => ({ key: "post-revealed", autoOpen: false }));

      expect(state.open).toBe(false);

      openCollapsibleBlock("post-revealed");

      expect(state.open).toBe(true);
    });

    cleanup();
  });

  it("expands a block for its key, from the block or from a reveal", () => {
    const cleanup = $effect.root(() => {
      const state = useCollapsibleBlockState(() => ({ key: "post-expanded", autoOpen: true }));
      const other = useCollapsibleBlockState(() => ({ key: "post-revealed-all", autoOpen: true }));

      expect(state.expanded).toBe(false);

      state.expand();
      expandCollapsibleBlock("post-revealed-all");

      expect(state.expanded).toBe(true);
      expect(other.expanded).toBe(true);
    });

    cleanup();
  });

  it("keeps a member's own choice over the automatic default", () => {
    const cleanup = $effect.root(() => {
      const state = useCollapsibleBlockState(() => ({ key: "post-chosen", autoOpen: true }));

      state.toggle(false);

      expect(state.open).toBe(false);
    });

    cleanup();
  });
});
