import type { CallLiveItem } from "$lib/components/calls/types";
import { describe, expect, it } from "vitest";
import { mergeLoadedItems, newerTopics, reassignedItem, upsertItem } from "./liveItems";

const item = (id: string, atMs: number, overrides: Partial<CallLiveItem> = {}): CallLiveItem => ({
  id,
  kind: "action",
  status: "open",
  text: `Item ${id}`,
  quote: `Quote ${id}`,
  seq: 1,
  atMs,
  speakerIdentity: "member:m1",
  speakerName: "Bruno",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: 1000,
  ...overrides,
});

const ids = (items: readonly CallLiveItem[]) => items.map(({ id }) => id);

describe("upsertItem", () => {
  it("replaces an item with the same id and keeps call order, ties by id", () => {
    const current = [item("b", 2000), item("c", 3000)];

    expect(ids(upsertItem(current, item("a", 2000)))).toEqual(["a", "b", "c"]);
    expect(upsertItem(current, item("b", 2000, { status: "dismissed" }))[0]?.status).toBe(
      "dismissed",
    );
  });
});

describe("mergeLoadedItems", () => {
  it("adds only unknown items and returns the same list when nothing is new", () => {
    const current = [item("b", 2000, { status: "dismissed" })];

    expect(ids(mergeLoadedItems(current, [item("a", 1000), item("b", 2000)]))).toEqual(["a", "b"]);
    expect(mergeLoadedItems(current, [item("b", 2000)])).toBe(current);
  });
});

describe("newerTopics", () => {
  it("keeps the highest revision", () => {
    const two = { revision: 2, topics: ["pricing"] };

    expect(newerTopics(null, two)).toBe(two);
    expect(newerTopics(two, { revision: 1, topics: ["older"] })).toBe(two);
    expect(newerTopics(two, null)).toBe(two);
    expect(newerTopics(two, { revision: 3, topics: [] })).toEqual({ revision: 3, topics: [] });
  });
});

describe("reassignedItem", () => {
  it("reads a member owner's id from the identity", () => {
    expect(reassignedItem(item("a", 1), { identity: "member:m7", name: "Fabia" })).toMatchObject({
      ownerIdentity: "member:m7",
      ownerName: "Fabia",
      ownerMemberId: "m7",
      ownerParticipantId: null,
    });
  });

  it("reads a guest owner's participant from the identity", () => {
    expect(reassignedItem(item("a", 1), { identity: "guest:p9", name: "Priya" })).toMatchObject({
      ownerIdentity: "guest:p9",
      ownerMemberId: null,
      ownerParticipantId: "p9",
    });
  });
});
