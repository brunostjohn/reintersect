/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MemberPresence } from "@reintersect/effect/schema";
import type { AboutMember } from "./types";
import {
  ABOUT_MEMBER_LIMIT,
  flattenBookmarkTree,
  seeAllMembersLabel,
  shownAboutMembers,
} from "./aboutModel";

jest.mock("@reintersect/effect/clientUtils", () =>
  jest.requireActual("../../../../packages/effect/src/utils/userDisplayName"),
);

const row = (id: string, kind: "link" | "folder", parentId: string | null = null) => ({
  id,
  kind,
  parentId,
});

const ROWS = [
  row("docs", "link"),
  row("design", "folder"),
  row("figma", "link", "design"),
  row("tokens", "link", "design"),
  row("empty", "folder"),
];

describe("flattenBookmarkTree", () => {
  it("lists top-level rows only while every folder is closed", () => {
    expect(
      flattenBookmarkTree({ rows: ROWS, expanded: new Set() }).map(({ row: item, depth }) => [
        item.id,
        depth,
      ]),
    ).toEqual([
      ["docs", 0],
      ["design", 0],
      ["empty", 0],
    ]);
  });

  it("nests an open folder's links one level in, right under it", () => {
    expect(
      flattenBookmarkTree({ rows: ROWS, expanded: new Set(["design", "empty"]) }).map(
        ({ row: item, depth }) => [item.id, depth],
      ),
    ).toEqual([
      ["docs", 0],
      ["design", 0],
      ["figma", 1],
      ["tokens", 1],
      ["empty", 0],
    ]);
  });
});

const member = (memberId: string, name: string): AboutMember => ({
  id: `team-member-${memberId}`,
  memberId,
  name,
  user: null,
});

const presenceOf =
  (presence: Record<string, MemberPresence>) =>
  (memberId: string): MemberPresence =>
    presence[memberId] ?? "offline";

describe("shownAboutMembers", () => {
  it("puts the viewer in the list and sorts everyone by presence, then name", () => {
    const shown = shownAboutMembers({
      self: [member("me", "Mira")],
      members: [member("a", "Ada"), member("b", "Ben"), member("c", "Cleo")],
      presenceOf: presenceOf({ me: "online", b: "online", c: "idle" }),
    });

    expect(shown.map(({ name }) => name)).toEqual(["Ben", "Mira", "Cleo", "Ada"]);
  });

  it("shows at most twelve people", () => {
    const members = Array.from({ length: 20 }, (_, index) => member(`m${index}`, `P${index}`));

    expect(shownAboutMembers({ self: [], members, presenceOf: presenceOf({}) })).toHaveLength(
      ABOUT_MEMBER_LIMIT,
    );
  });
});

describe("seeAllMembersLabel", () => {
  it("links to every member only when some are hidden", () => {
    expect(seeAllMembersLabel({ count: undefined, shown: 3 })).toBeUndefined();
    expect(seeAllMembersLabel({ count: { count: 3, capped: false }, shown: 3 })).toBeUndefined();
    expect(seeAllMembersLabel({ count: { count: 40, capped: false }, shown: 12 })).toBe(
      "See all 40 members",
    );
    expect(seeAllMembersLabel({ count: { count: 99, capped: true }, shown: 12 })).toBe(
      "See all 99+ members",
    );
  });
});
