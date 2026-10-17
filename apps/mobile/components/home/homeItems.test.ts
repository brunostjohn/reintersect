/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type {
  HomeBodyInput,
  HomeCirclesInput,
  HomeExternalInput,
  HomeItemsInput,
  HomePeopleInput,
  HomeRowTypes,
  HomeSectionKey,
} from "./types";
import { HOME_UPCOMING_LIMIT, homeItems } from "./homeItems";

const circle = (teamId: string) => ({ teamId });
const person = (personId: string) => ({ personId });
const call = (id: string) => ({ call: { id } });

const CIRCLES: HomeCirclesInput<HomeRowTypes> = {
  failed: false,
  loading: false,
  hasCircles: true,
  pinned: [circle("pinned")],
  active: [circle("active")],
  peeks: [],
};

const PEOPLE: HomePeopleInput<HomeRowTypes> = {
  failed: false,
  loading: false,
  hasPeople: true,
  pinned: [person("ada")],
  active: [person("bo")],
};

const NO_EXTERNAL: HomeExternalInput<HomeRowTypes> = { shown: false, top: [], seeAll: false };

interface BodyPatch {
  readonly circles?: Partial<HomeCirclesInput<HomeRowTypes>>;
  readonly external?: HomeExternalInput<HomeRowTypes>;
}

const readyBody = ({ circles, external }: BodyPatch = {}): HomeBodyInput<HomeRowTypes> => ({
  state: "ready",
  circles: { ...CIRCLES, ...circles },
  external: external ?? NO_EXTERNAL,
  people: PEOPLE,
});

const input = (
  overrides: Partial<HomeItemsInput<HomeRowTypes>> = {},
): HomeItemsInput<HomeRowTypes> => ({
  chatEnabled: true,
  isAdminOrOwner: false,
  collapsed: new Set<HomeSectionKey>(),
  upcoming: { calls: [], expanded: false },
  favourites: { rows: [], failed: false, editing: false },
  body: readyBody(),
  ...overrides,
});

const keys = (overrides: Partial<HomeItemsInput<HomeRowTypes>> = {}) =>
  homeItems(input(overrides)).map((item) => item.key);

describe("homeItems", () => {
  it("orders the chat Home as brief, circles, people, favourites, drafts", () => {
    expect(keys({ favourites: { rows: [{ id: "fav" }], failed: false, editing: false } })).toEqual([
      "block:warnings",
      "block:chatImport",
      "block:checklist",
      "block:catchUp",
      "circles:header",
      "circles:pinned",
      "circles:active",
      "circles:seeMore",
      "people:header",
      "people:ada",
      "people:bo",
      "people:seeMore",
      "favourites:header",
      "favourites:fav",
      "block:drafts",
      "block:accountLinks",
    ]);
  });

  it("keeps the legacy order with drafts and favourites before the body", () => {
    const order = keys({
      chatEnabled: false,
      favourites: { rows: [{ id: "fav" }], failed: false, editing: false },
    });

    expect(order.indexOf("block:drafts")).toBeLessThan(order.indexOf("favourites:header"));
    expect(order.indexOf("favourites:header")).toBeLessThan(order.indexOf("circles:header"));
    expect(order).not.toContain("block:catchUp");
  });

  it("adds the create rows for admins", () => {
    const order = keys({ isAdminOrOwner: true });

    expect(order.indexOf("circles:add")).toBe(order.indexOf("circles:seeMore") + 1);
    expect(order.indexOf("people:add")).toBe(order.indexOf("people:seeMore") + 1);
  });

  it("keeps a collapsed section's header and drops its rows", () => {
    const items = homeItems(input({ collapsed: new Set<HomeSectionKey>(["circles"]) }));
    const header = items.find((item) => item.key === "circles:header");

    expect(header).toMatchObject({ kind: "header", open: false });
    expect(items.some((item) => item.key === "circles:pinned")).toBe(false);
    expect(items.some((item) => item.key === "people:ada")).toBe(true);
  });

  it("shows nothing for a cold body and the offline state when offline", () => {
    expect(keys({ body: { state: "cold", offline: false } })).not.toContain("circles:header");
    expect(keys({ body: { state: "cold", offline: true } })).toContain("block:offline");
  });

  it("shows an error row, an empty row or nothing while loading", () => {
    const empty = { pinned: [], active: [], hasCircles: false };

    expect(keys({ body: readyBody({ circles: { failed: true } }) })).toContain("circles:error");
    expect(keys({ body: readyBody({ circles: empty }) })).toContain("circles:empty");
    expect(keys({ body: readyBody({ circles: { ...empty, loading: true } }) })).not.toContain(
      "circles:empty",
    );
  });

  it("lists external circles with their own keys and the see-all row", () => {
    const body = readyBody({ external: { shown: true, top: [circle("pinned")], seeAll: true } });

    expect(keys({ body })).toEqual(
      expect.arrayContaining(["external:header", "external:pinned", "external:seeMore"]),
    );
  });

  it("caps upcoming calls until expanded", () => {
    const calls = ["a", "b", "c", "d", "e"].map(call);
    const collapsed = homeItems(input({ upcoming: { calls, expanded: false } }));
    const expanded = homeItems(input({ upcoming: { calls, expanded: true } }));

    expect(collapsed.filter((item) => item.kind === "call")).toHaveLength(HOME_UPCOMING_LIMIT);
    expect(collapsed.find((item) => item.kind === "callsMore")).toMatchObject({ rest: 2 });
    expect(expanded.filter((item) => item.kind === "call")).toHaveLength(5);
  });

  it("omits the upcoming section when there are no calls", () => {
    expect(keys()).not.toContain("upcoming:header");
  });

  it("swaps favourite rows for the reorder list while editing two or more", () => {
    const rows = [{ id: "one" }, { id: "two" }];

    expect(keys({ favourites: { rows, failed: false, editing: true } })).toContain(
      "favourites:reorder",
    );
    expect(keys({ favourites: { rows: [rows[0]], failed: false, editing: true } })).toContain(
      "favourites:one",
    );
  });

  it("places each favourite with its index and count", () => {
    const rows = [{ id: "one" }, { id: "two" }];
    const favourites = homeItems(input({ favourites: { rows, failed: false, editing: false } }));

    expect(favourites.filter((item) => item.kind === "favourite")).toEqual([
      expect.objectContaining({ index: 0, count: 2 }),
      expect.objectContaining({ index: 1, count: 2 }),
    ]);
  });

  it("shows only the favourites error when favourites failed", () => {
    const order = keys({ favourites: { rows: [], failed: true, editing: false } });

    expect(order).toContain("favourites:error");
    expect(order).not.toContain("favourites:header");
  });

  it("keeps every key unique", () => {
    const items = homeItems(
      input({
        isAdminOrOwner: true,
        upcoming: { calls: [call("a")], expanded: false },
        favourites: { rows: [{ id: "pinned" }], failed: false, editing: false },
      }),
    );

    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
  });
});
