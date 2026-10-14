import type { MemberPresence } from "@reintersect/effect/schema";
import type { CircleMember, ThisCircle } from "./types";
import { describe, expect, it } from "vitest";
import {
  circleCardAction,
  circleCardCircle,
  circleMembers,
  isPlainClick,
  sortByPresence,
} from "./circleCard";

const member = (key: string, name: string): CircleMember => ({
  id: `team-member-${key}`,
  memberId: `member-${key}`,
  name,
  user: { id: `user-${key}`, name },
});

const PRESENCE: Readonly<Record<string, MemberPresence>> = {
  "member-ava": "offline",
  "member-noah": "online",
  "member-priya": "dnd",
  "member-mateo": "idle",
  "member-june": "online",
};

const presenceOf = (memberId: string) => PRESENCE[memberId] ?? "offline";

describe("sortByPresence", () => {
  it("puts online people first, then idle, do not disturb and offline, by name within each", () => {
    const sorted = sortByPresence(
      [
        member("ava", "Ava Okafor"),
        member("noah", "Noah Brennan"),
        member("priya", "Priya Shah"),
        member("mateo", "Mateo Lopez"),
        member("june", "june Park"),
      ],
      presenceOf,
    );

    expect(sorted.map(({ name }) => name)).toEqual([
      "june Park",
      "Noah Brennan",
      "Mateo Lopez",
      "Priya Shah",
      "Ava Okafor",
    ]);
  });
});

describe("circleCardAction", () => {
  it("opens a circle you're in", () => {
    expect(circleCardAction("public", { joinedAt: 1 })).toBe("open");
    expect(circleCardAction("private", { joinedAt: 1 })).toBe("open");
  });

  it("offers Join on a public circle you're only peeking at", () => {
    expect(circleCardAction("public", { joinedAt: null })).toBe("join");
  });

  it("never offers Join on a private circle or without a membership row", () => {
    expect(circleCardAction("private", { joinedAt: null })).toBe("open");
    expect(circleCardAction("public", undefined)).toBe("open");
  });
});

describe("circleCardCircle", () => {
  it("drops a blank description and a missing banner", () => {
    const circle = {
      id: "team-launch",
      slug: "launch",
      name: "Launch",
      emoji: "🚀",
      description: "   ",
      image: "",
      visibility: "public",
    } as unknown as ThisCircle;

    expect(circleCardCircle(circle)).toEqual({
      id: "team-launch",
      slug: "launch",
      name: "Launch",
      emoji: "🚀",
      description: null,
      image: null,
      visibility: "public",
    });
  });
});

describe("circleMembers", () => {
  it("names each member from their user", () => {
    const circle = {
      teamMembers: [
        {
          id: "team-member-ava",
          memberId: "member-ava",
          member: { user: { id: "user-ava", firstName: "Ava", lastName: "Okafor" } },
        },
      ],
    } as unknown as Pick<ThisCircle, "teamMembers">;

    expect(circleMembers(circle)).toEqual([
      {
        id: "team-member-ava",
        memberId: "member-ava",
        name: "Ava Okafor",
        user: { id: "user-ava", firstName: "Ava", lastName: "Okafor" },
      },
    ]);
  });
});

describe("isPlainClick", () => {
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("only treats an unmodified primary click as in-app navigation", () => {
    expect(isPlainClick(click)).toBe(true);
    expect(isPlainClick({ ...click, metaKey: true })).toBe(false);
    expect(isPlainClick({ ...click, ctrlKey: true })).toBe(false);
    expect(isPlainClick({ ...click, button: 1 })).toBe(false);
  });
});
