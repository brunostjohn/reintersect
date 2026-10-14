import type { ActorIdentity, MemberIdentity } from "$lib/identity/actorIdentity";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { formatZonedTime, hoverCardMemberId } from "./memberCard";

const ADA: MemberIdentity = {
  kind: "member",
  id: "actor-ada",
  name: "Ada Lovelace",
  subtitle: null,
  avatarId: "member-ada",
  user: { name: "Ada Lovelace" },
  href: "/people/member-ada",
};

const AGENT: ActorIdentity = {
  kind: "agent",
  id: "reintersect",
  name: "Reintersect",
  subtitle: null,
  avatarId: "reintersect",
  href: undefined,
};

describe("formatZonedTime", () => {
  it("formats the time in the member's zone on a 12-hour clock", () => {
    const time = Date.UTC(2026, 9, 12, 7, 12);

    expect(formatZonedTime({ time, timeZone: "Asia/Tokyo" })).toEqual(Option.some("4:12 PM"));
  });

  it("gives nothing for a zone the runtime does not know", () => {
    expect(formatZonedTime({ time: 0, timeZone: "Not/AZone" })).toEqual(Option.none());
  });
});

describe("hoverCardMemberId", () => {
  it("returns the member id for a loaded human member", () => {
    expect(hoverCardMemberId(ADA)).toBe("member-ada");
  });

  it.each([
    ["an agent", AGENT],
    ["an author whose member has not loaded", { ...ADA, name: undefined, user: null }],
  ])("returns nothing for %s", (_label, identity) => {
    expect(hoverCardMemberId(identity)).toBeNull();
  });
});
