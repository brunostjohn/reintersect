import type { CallMoment } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { mergeMoments, newerHeadline } from "./liveMoments";

const moment = (id: string, atMs: number): CallMoment => ({
  id,
  kind: "agreement",
  atMs,
  seq: 1,
  participantIdentity: "member:m1",
  name: "Grace Hopper",
  text: `Line ${id}`,
  mentionedMemberId: null,
});

const ids = (moments: readonly CallMoment[]) => moments.map(({ id }) => id);

describe("mergeMoments", () => {
  it("orders moments by their place on the call timeline", () => {
    expect(ids(mergeMoments([moment("b", 20)], [moment("c", 30), moment("a", 10)]))).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("keeps the list it holds when nothing new arrives", () => {
    const current = [moment("a", 10)];

    expect(mergeMoments(current, [moment("a", 10)])).toBe(current);
  });

  it("drops duplicates inside one batch", () => {
    expect(ids(mergeMoments([], [moment("a", 10), moment("a", 10)]))).toEqual(["a"]);
  });
});

describe("newerHeadline", () => {
  const early = { text: "on the invite email", atMs: 60_000 };
  const late = { text: "on the pricing page now", atMs: 120_000 };

  it("takes the later line", () => {
    expect(newerHeadline(early, late)).toBe(late);
    expect(newerHeadline(late, early)).toBe(late);
  });

  it("keeps the current line when nothing arrives", () => {
    expect(newerHeadline(early, null)).toBe(early);
    expect(newerHeadline(null, late)).toBe(late);
  });
});
