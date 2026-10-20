import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { SidebarCarry } from "./sidebarCarry.svelte";

describe("sidebar current destination", () => {
  it("keeps listed rows in place and retains one off-list destination after navigating away", () => {
    const dispose = $effect.root(() => {
      const state = $state({ currentId: "b", pool: ["a", "b", "c", "d"] });
      const carried = new SidebarCarry({
        rows: () => ["a", "b"],
        pool: () => state.pool,
        currentId: () => state.currentId,
        key: (id) => id,
      });
      flushSync();
      expect(carried.rows).toEqual(["a", "b"]);

      state.currentId = "c";
      flushSync();
      expect(carried.rows).toEqual(["c", "a", "b"]);

      state.currentId = "a";
      flushSync();
      expect(carried.rows).toEqual(["c", "a", "b"]);

      state.currentId = "another-section";
      flushSync();
      expect(carried.rows).toEqual(["c", "a", "b"]);

      state.currentId = "d";
      flushSync();
      expect(carried.rows).toEqual(["d", "a", "b"]);

      state.pool = ["a", "b", "c"];
      flushSync();
      expect(carried.rows).toEqual(["a", "b"]);

      state.currentId = "another-section";
      state.pool = ["a", "b", "c", "d"];
      flushSync();
      expect(carried.rows).toEqual(["a", "b"]);
    });
    dispose();
  });
});
