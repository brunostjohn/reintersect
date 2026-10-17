/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MemberPresence } from "@reintersect/effect/schema";
import type { CircleMember, ThisCircle } from "./types";
import {
  CIRCLE_CARD_FACES,
  circleCardAction,
  circleCardCircle,
  circleCardFaces,
  circleMembers,
  sortByPresence,
} from "./circleCardModel";

jest.mock("@reintersect/effect/clientUtils", () =>
  jest.requireActual("../../../../packages/effect/src/utils/userDisplayName"),
);

const member = (memberId: string, name: string): CircleMember => ({
  id: `team-member-${memberId}`,
  memberId,
  name,
});

const presenceOf =
  (presence: Record<string, MemberPresence>) =>
  (memberId: string): MemberPresence =>
    presence[memberId] ?? "offline";

describe("sortByPresence", () => {
  it("puts online people first, then idle, do not disturb and offline, then by name", () => {
    const members = [
      member("a", "Zed"),
      member("b", "amy"),
      member("c", "Bea"),
      member("d", "Cal"),
      member("e", "Ann"),
    ];
    const sorted = sortByPresence(
      members,
      presenceOf({ a: "online", b: "dnd", c: "online", d: "idle" }),
    );

    expect(sorted.map(({ name }) => name)).toEqual(["Bea", "Zed", "Cal", "amy", "Ann"]);
  });
});

describe("circleCardFaces", () => {
  it("keeps the first three faces after sorting", () => {
    const faces = circleCardFaces(
      [member("a", "Ann"), member("b", "Bob"), member("c", "Cy"), member("d", "Di")],
      presenceOf({ d: "online" }),
    );

    expect(faces).toHaveLength(CIRCLE_CARD_FACES);
    expect(faces.map(({ memberId }) => memberId)).toEqual(["d", "a", "b"]);
  });
});

describe("circleCardAction", () => {
  it("offers Join on a public circle you're peeking at", () => {
    expect(circleCardAction("public", { joinedAt: null })).toBe("join");
  });

  it("offers Open once you've joined, for private circles, and without a membership row", () => {
    expect(circleCardAction("public", { joinedAt: 1 })).toBe("open");
    expect(circleCardAction("private", { joinedAt: null })).toBe("open");
    expect(circleCardAction("public", undefined)).toBe("open");
  });
});

describe("circleCardCircle", () => {
  it("trims the description and drops empty images", () => {
    const circle = circleCardCircle({
      id: "team-1",
      slug: "design",
      name: "Design",
      emoji: "🎨",
      description: "  Pixels and plans  ",
      image: "",
      imageTransformedAt: null,
      visibility: "public",
      teamMembers: [],
    } as unknown as ThisCircle);

    expect(circle).toEqual({
      id: "team-1",
      slug: "design",
      name: "Design",
      emoji: "🎨",
      description: "Pixels and plans",
      image: null,
      imageTransformedAt: null,
      visibility: "public",
    });
  });
});

describe("circleMembers", () => {
  it("names each member from their user", () => {
    const rows = circleMembers({
      teamMembers: [
        {
          id: "tm-1",
          memberId: "m-1",
          member: { user: { firstName: "Ada", lastName: "Lovelace" } },
        },
        { id: "tm-2", memberId: "m-2", member: null },
      ],
    } as unknown as ThisCircle);

    expect(rows).toEqual([
      { id: "tm-1", memberId: "m-1", name: "Ada Lovelace" },
      { id: "tm-2", memberId: "m-2", name: "" },
    ]);
  });
});
