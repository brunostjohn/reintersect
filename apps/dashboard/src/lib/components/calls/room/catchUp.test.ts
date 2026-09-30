import type { CallLiveItem } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { catchUpFor } from "./catchUp";

const SELF = "member-self";

const item = (
  overrides: Partial<CallLiveItem> & Pick<CallLiveItem, "id" | "atMs">,
): CallLiveItem => ({
  kind: "agreement",
  status: "open",
  text: `Line ${overrides.id}`,
  quote: `Quote ${overrides.id}`,
  seq: 1,
  speakerIdentity: "member:m2",
  speakerName: "Fabia",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: 0,
  ...overrides,
});

const owned = (memberId: string, name: string) => ({
  ownerParticipantId: `participant-${memberId}`,
  ownerIdentity: `member:${memberId}`,
  ownerName: name,
  ownerMemberId: memberId,
});

const base = {
  headline: null,
  fromMs: 1000,
  toMs: 10_000,
  selfMemberId: SELF,
  listenerStates: ["listening"] as const,
};

const ids = (items: readonly CallLiveItem[]) =>
  catchUpFor({ ...base, items }).lines.map(({ id }) => id);

describe("catchUpFor", () => {
  it("keeps only the items inside the interval", () => {
    expect(
      ids([
        item({ id: "before", atMs: 999 }),
        item({ id: "start", atMs: 1000 }),
        item({ id: "end", atMs: 10_000 }),
        item({ id: "after", atMs: 10_001 }),
      ]),
    ).toEqual(["end", "start"]);
  });

  it("leads with a note for the viewer, then their own items, then the rest, newest first", () => {
    expect(
      ids([
        item({ id: "ask", kind: "ask", atMs: 9000 }),
        item({ id: "theirs", kind: "action", atMs: 8000, ...owned("member-2", "Bruno") }),
        item({ id: "yours-old", kind: "action", atMs: 3000, ...owned(SELF, "Ada") }),
        item({ id: "yours-new", kind: "ask", atMs: 7000, ...owned(SELF, "Ada") }),
        item({ id: "note", kind: "note", addresseeMemberId: SELF, atMs: 2000 }),
        item({ id: "agreement", atMs: 6000 }),
      ]),
    ).toEqual(["note", "yours-new", "yours-old", "ask", "theirs"]);
  });

  it("marks a note for the viewer and the viewer's own items as theirs", () => {
    const result = catchUpFor({
      ...base,
      items: [
        item({
          id: "note",
          kind: "note",
          addresseeMemberId: SELF,
          addresseeName: "Ada",
          speakerName: "Sam",
          text: "Finance wants the annual numbers by Friday",
          atMs: 3000,
          seq: 7,
        }),
        item({ id: "yours", kind: "action", atMs: 2500, ...owned(SELF, "Ada") }),
        item({ id: "agreement", atMs: 2000 }),
      ],
    });

    expect(result.lines).toEqual([
      {
        id: "note",
        kind: "note",
        text: "Finance wants the annual numbers by Friday",
        name: "Sam",
        atMs: 3000,
        seq: 7,
        mine: true,
      },
      {
        id: "yours",
        kind: "action",
        text: "Line yours",
        name: "Ada",
        atMs: 2500,
        seq: 1,
        mine: true,
      },
      {
        id: "agreement",
        kind: "agreement",
        text: "Line agreement",
        name: "Fabia",
        atMs: 2000,
        seq: 1,
        mine: false,
      },
    ]);
  });

  it("names the owner of an action or ask, and the speaker otherwise", () => {
    const { lines } = catchUpFor({
      ...base,
      items: [
        item({ id: "owned", kind: "action", atMs: 4000, ...owned("member-2", "Bruno") }),
        item({ id: "open-ask", kind: "ask", atMs: 3000, speakerName: "Grace" }),
      ],
    });

    expect(lines.map(({ name }) => name)).toEqual(["Bruno", "Grace"]);
  });

  it("leaves out a note for someone else, dismissed items and duplicates", () => {
    expect(
      ids([
        item({ id: "other-note", kind: "note", addresseeMemberId: "member-2", atMs: 2000 }),
        item({ id: "dismissed", atMs: 3000, status: "dismissed" }),
        item({ id: "kept", atMs: 4000 }),
        item({ id: "kept", atMs: 4000 }),
      ]),
    ).toEqual(["kept"]);
  });

  it("shows a line said twice once, keeping the newest", () => {
    const result = catchUpFor({
      ...base,
      items: [
        item({ id: "first", atMs: 2000, text: "Annual ships first." }),
        item({ id: "again", atMs: 5000, text: "annual ships first" }),
        item({ id: "action", kind: "action", atMs: 3000, text: "Annual ships first." }),
      ],
    });

    expect(result.lines.map(({ id }) => id)).toEqual(["again", "action"]);
  });

  it("caps the lines at five", () => {
    const items = Array.from({ length: 8 }, (_, index) =>
      item({ id: `d${index}`, atMs: 2000 + index }),
    );

    expect(ids(items)).toEqual(["d7", "d6", "d5", "d4", "d3"]);
  });

  it("passes the headline through", () => {
    const headline = { text: "on the pricing page now", atMs: 9000 };

    expect(catchUpFor({ ...base, headline, items: [] }).headline).toBe(headline);
  });

  it("marks the interval unheard only when the listener was down the whole time", () => {
    const listened = (listenerStates: readonly ("listening" | "paused" | "down")[]) =>
      catchUpFor({ ...base, items: [], listenerStates }).listened;

    expect(listened(["down"])).toBe(false);
    expect(listened([])).toBe(false);
    expect(listened(["down", "listening"])).toBe(true);
    expect(listened(["paused"])).toBe(true);
  });
});
