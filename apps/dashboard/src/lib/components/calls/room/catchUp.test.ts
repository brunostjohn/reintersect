import type { CallMoment } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { catchUpFor } from "./catchUp";

const SELF = "member-self";

const moment = (overrides: Partial<CallMoment> & Pick<CallMoment, "id" | "atMs">): CallMoment => ({
  kind: "agreement",
  seq: 1,
  participantIdentity: "member:m2",
  name: "Fabia",
  text: `Line ${overrides.id}`,
  mentionedMemberId: null,
  ...overrides,
});

const base = {
  headline: null,
  fromMs: 1000,
  toMs: 10_000,
  selfMemberId: SELF,
  listenerStates: ["listening"] as const,
};

const ids = (moments: readonly CallMoment[]) =>
  catchUpFor({ ...base, moments }).lines.map(({ id }) => id);

describe("catchUpFor", () => {
  it("keeps only the moments inside the interval", () => {
    expect(
      ids([
        moment({ id: "before", atMs: 999 }),
        moment({ id: "start", atMs: 1000 }),
        moment({ id: "end", atMs: 10_000 }),
        moment({ id: "after", atMs: 10_001 }),
      ]),
    ).toEqual(["end", "start"]);
  });

  it("puts the viewer's mentions first, then agreements, then promises, newest first in each", () => {
    expect(
      ids([
        moment({ id: "promise-old", kind: "promise", atMs: 2000 }),
        moment({ id: "agreement-old", atMs: 3000 }),
        moment({ id: "mine-old", kind: "mention", mentionedMemberId: SELF, atMs: 4000 }),
        moment({ id: "promise-new", kind: "promise", atMs: 5000 }),
        moment({ id: "agreement-new", atMs: 6000 }),
        moment({ id: "mine-new", kind: "mention", mentionedMemberId: SELF, atMs: 7000 }),
      ]),
    ).toEqual(["mine-new", "mine-old", "agreement-new", "agreement-old", "promise-new"]);
  });

  it("leaves out mentions of other people and duplicate moments", () => {
    const result = catchUpFor({
      ...base,
      moments: [
        moment({ id: "other", kind: "mention", mentionedMemberId: "member-2", atMs: 2000 }),
        moment({ id: "mine", kind: "mention", mentionedMemberId: SELF, atMs: 3000 }),
        moment({ id: "mine", kind: "mention", mentionedMemberId: SELF, atMs: 3000 }),
      ],
    });

    expect(result.lines).toEqual([
      {
        id: "mine",
        kind: "mention",
        text: "Line mine",
        name: "Fabia",
        atMs: 3000,
        seq: 1,
        mine: true,
      },
    ]);
  });

  it("leads with a note for the viewer, then their mentions, and puts requests last", () => {
    expect(
      ids([
        moment({ id: "request", kind: "request", atMs: 9000 }),
        moment({ id: "promise", kind: "promise", atMs: 8000 }),
        moment({ id: "mention", kind: "mention", mentionedMemberId: SELF, atMs: 7000 }),
        moment({ id: "note", kind: "note", mentionedMemberId: SELF, atMs: 2000 }),
        moment({ id: "agreement", atMs: 6000 }),
      ]),
    ).toEqual(["note", "mention", "agreement", "promise", "request"]);
  });

  it("leaves out a note for someone else", () => {
    const result = catchUpFor({
      ...base,
      moments: [moment({ id: "note", kind: "note", mentionedMemberId: "member-2", atMs: 2000 })],
    });

    expect(result.lines).toEqual([]);
  });

  it("shows a line said twice once, keeping the newest", () => {
    const result = catchUpFor({
      ...base,
      moments: [
        moment({ id: "first", atMs: 2000, text: "So we agree, annual ships first." }),
        moment({ id: "again", atMs: 5000, text: "so we agree annual ships first" }),
        moment({
          id: "promise",
          kind: "promise",
          atMs: 3000,
          text: "So we agree, annual ships first.",
        }),
      ],
    });

    expect(result.lines.map(({ id }) => id)).toEqual(["again", "promise"]);
  });

  it("caps the lines at five", () => {
    const moments = Array.from({ length: 8 }, (_, index) =>
      moment({ id: `d${index}`, atMs: 2000 + index }),
    );

    expect(ids(moments)).toEqual(["d7", "d6", "d5", "d4", "d3"]);
  });

  it("passes the headline through", () => {
    const headline = { text: "on the pricing page now", atMs: 9000 };

    expect(catchUpFor({ ...base, headline, moments: [] }).headline).toBe(headline);
  });

  it("marks the interval unheard only when the listener was down the whole time", () => {
    const listened = (listenerStates: readonly ("listening" | "paused" | "down")[]) =>
      catchUpFor({ ...base, moments: [], listenerStates }).listened;

    expect(listened(["down"])).toBe(false);
    expect(listened([])).toBe(false);
    expect(listened(["down", "listening"])).toBe(true);
    expect(listened(["paused"])).toBe(true);
  });
});
