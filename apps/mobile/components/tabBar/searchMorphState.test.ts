/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { SearchMorphAction, SearchMorphState } from "@/components/tabBar/searchMorphState";
import { SEARCH_MORPH_IDLE, searchMorphReducer } from "@/components/tabBar/searchMorphState";

const run = (
  actions: ReadonlyArray<SearchMorphAction>,
  from: SearchMorphState = SEARCH_MORPH_IDLE,
) => actions.reduce(searchMorphReducer, from);

const SEARCHING = run([
  { type: "open", morphing: true },
  { type: "switch" },
  { type: "settle" },
  { type: "arrive" },
]);

describe("searchMorphReducer: open", () => {
  it("shows the overlay at the focused stage and drops the bar's glass in one step", () => {
    expect(run([{ type: "open", morphing: true }])).toMatchObject({
      phase: "opening",
      stage: "focused",
      motion: 1,
      overlay: true,
      glass: false,
      switched: false,
    });
  });

  it("switches tabs at once without the overlay when it cannot morph", () => {
    expect(run([{ type: "open", morphing: false }])).toMatchObject({
      phase: "opening",
      stage: "bar",
      overlay: false,
      switched: true,
    });
  });

  it("hands over to the native toolbar on arrival", () => {
    expect(SEARCHING).toMatchObject({
      phase: "searching",
      stage: "unfocused",
      overlay: false,
      parked: true,
      settled: false,
      switched: false,
    });
  });

  it("ignores a second open while one is running", () => {
    const opening = run([{ type: "open", morphing: true }]);

    expect(run([{ type: "open", morphing: true }], opening)).toBe(opening);
  });
});

describe("searchMorphReducer: close", () => {
  it("only exits from search", () => {
    expect(run([{ type: "exit" }])).toBe(SEARCH_MORPH_IDLE);
    expect(run([{ type: "exit" }], SEARCHING).phase).toBe("closing");
  });

  it("retracts to the bar with the real bar stowed and its glass already on", () => {
    expect(run([{ type: "exit" }, { type: "retract", morphing: true }], SEARCHING)).toMatchObject({
      phase: "closing",
      stage: "bar",
      motion: SEARCHING.motion + 1,
      overlay: true,
      glass: true,
      parked: false,
      stowed: true,
    });
  });

  it("returns straight to the bar when it cannot morph", () => {
    expect(run([{ type: "exit" }, { type: "retract", morphing: false }], SEARCHING)).toMatchObject({
      phase: "idle",
      stage: "bar",
      overlay: false,
      glass: true,
      parked: false,
      stowed: false,
    });
  });

  it("reveals the icons, hands the return tab over and lands in order", () => {
    const retracted = run([{ type: "exit" }, { type: "retract", morphing: true }], SEARCHING);
    const shown = run([{ type: "shown" }], retracted);
    const handing = run([{ type: "hand" }], shown);

    expect(shown).toMatchObject({ landing: true, revealing: true, handing: false });
    expect(handing.handing).toBe(true);
    expect(run([{ type: "land" }], handing)).toMatchObject({
      phase: "idle",
      overlay: false,
      glass: true,
      stowed: false,
      landing: false,
      revealing: false,
      handing: false,
    });
  });

  it("starts a new close without the previous close's hand-off", () => {
    const stale = { ...SEARCHING, revealing: true, handing: true };

    expect(run([{ type: "exit" }], stale)).toMatchObject({ revealing: false, handing: false });
  });
});

describe("searchMorphReducer: reset", () => {
  it("returns to idle from any phase, keeping the motion count and bumping the session", () => {
    const reset = run([{ type: "reset" }], { ...SEARCHING, motion: 7, session: 2 });

    expect(reset).toEqual({ ...SEARCH_MORPH_IDLE, motion: 7, session: 3 });
  });
});
