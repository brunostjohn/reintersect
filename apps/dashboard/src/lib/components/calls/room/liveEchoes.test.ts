import type { CallEcho } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { appendEchoes, prependEcho, unknownEchoes } from "./liveEchoes";

const echo = (id: string, observedAt: number): CallEcho => ({
  id,
  kind: "decision",
  text: `Decision ${id}`,
  quote: null,
  permalink: null,
  observedAt,
  sourceLabel: null,
  memberId: null,
  action: null,
  atMs: null,
});

const ids = (echoes: readonly CallEcho[]) => echoes.map(({ id }) => id);

describe("liveEchoes", () => {
  it("prepends a new echo and ignores one it already holds", () => {
    const first = prependEcho([], echo("a", 1));
    const second = prependEcho(first, echo("b", 2));

    expect(ids(second)).toEqual(["b", "a"]);
    expect(prependEcho(second, echo("a", 1))).toBe(second);
  });

  it("keeps the list newest first when an echo arrives out of order", () => {
    expect(ids(prependEcho([echo("b", 2)], echo("a", 1)))).toEqual(["b", "a"]);
  });

  it("puts the later arrival first when two echoes share a time", () => {
    expect(ids(prependEcho([echo("a", 1)], echo("b", 1)))).toEqual(["b", "a"]);
  });

  it("finds the loaded echoes it doesn't hold yet, newest stored first", () => {
    const loaded = [echo("a", 1), echo("b", 2), echo("c", 3)];

    expect(ids(unknownEchoes([echo("b", 2)], loaded))).toEqual(["c", "a"]);
  });

  it("keeps one copy of an echo the load replays twice", () => {
    const loaded = [echo("a", 1), echo("b", 2), echo("a", 1)];

    expect(ids(unknownEchoes([echo("c", 3)], loaded))).toEqual(["a", "b"]);
    expect(ids(unknownEchoes([echo("a", 1)], loaded))).toEqual(["b"]);
  });

  it("merges oldest-first loaded echoes behind live ones, newest first", () => {
    const current = [echo("c", 3)];
    const loaded = [echo("a", 1), echo("b", 2)];

    expect(ids(appendEchoes(current, unknownEchoes(current, loaded)))).toEqual(["c", "b", "a"]);
  });

  it("sorts a loaded echo ahead of an older live one", () => {
    const current = [echo("a", 1)];
    const loaded = [echo("b", 2)];

    expect(ids(appendEchoes(current, unknownEchoes(current, loaded)))).toEqual(["b", "a"]);
  });
});
