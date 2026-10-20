import { flushSync } from "svelte";
import { expect, it } from "vitest";
import { SidebarRanking } from "./sidebarRanking.svelte";

it("updates activity ordering except while the sidebar is being used", () => {
  const dispose = $effect.root(() => {
    const state = $state({ rows: ["a", "b"], paused: false });
    const ranking = new SidebarRanking({ rows: () => state.rows, paused: () => state.paused });
    flushSync();
    expect(ranking.rows).toEqual(["a", "b"]);
    state.rows = ["b", "a"];
    flushSync();
    expect(ranking.rows).toEqual(["b", "a"]);
    state.paused = true;
    flushSync();
    state.rows = ["c", "a"];
    flushSync();
    expect(ranking.rows).toEqual(["b", "a"]);
    state.paused = false;
    flushSync();
    expect(ranking.rows).toEqual(["c", "a"]);
  });
  dispose();
});

it("allows initial rows to load while the drawer is already open", () => {
  const dispose = $effect.root(() => {
    const state = $state({ rows: [] as string[], paused: true });
    const ranking = new SidebarRanking({ rows: () => state.rows, paused: () => state.paused });
    flushSync();
    expect(ranking.rows).toEqual([]);
    state.rows = ["a", "b"];
    flushSync();
    expect(ranking.rows).toEqual(["a", "b"]);
    state.rows = ["b", "a"];
    flushSync();
    expect(ranking.rows).toEqual(["a", "b"]);
  });
  dispose();
});

it("settles when ranking produces fresh arrays and a consumer reads the paused result", () => {
  const dispose = $effect.root(() => {
    const state = $state({ rows: [] as string[], paused: false });
    const ranking = new SidebarRanking({ rows: () => [...state.rows], paused: () => state.paused });
    const rendered = $state({ rows: [] as string[] });
    $effect(() => {
      rendered.rows = [...ranking.rows];
    });
    flushSync();
    state.paused = true;
    flushSync();
    expect(rendered.rows).toEqual([]);
    state.rows = ["a", "b"];
    flushSync();
    expect(rendered.rows).toEqual(["a", "b"]);
  });
  dispose();
});
