import { describe, expect, it } from "vitest";
import {
  conversationHasShares,
  conversationSharedWithCount,
  conversationShareEntries,
} from "$lib/components/agents/rows/shareEntries";

const user = (firstName: string) => ({ firstName, lastName: "Test", image: null });

const conversation = {
  memberId: "member-owner",
  member: { id: "member-owner", user: user("Owner") },
  sharedWithMembers: [
    { id: "grant-1", memberId: "member-a", member: { id: "member-a", user: user("Ada") } },
    { id: "grant-2", memberId: "member-b", member: { id: "member-b", user: user("Bo") } },
  ],
  sharedWithCircles: [
    { id: "grant-3", teamId: "team-1", team: { id: "team-1", name: "Frens", emoji: "👩‍💻" } },
  ],
} as never;

describe("conversationShareEntries", () => {
  it("puts the owner first, then circle badges, then member grants", () => {
    const entries = conversationShareEntries(conversation);

    expect(entries.map((entry) => entry.kind)).toStrictEqual([
      "member",
      "circle",
      "member",
      "member",
    ]);
    expect(entries[0]).toMatchObject({ kind: "member", id: "member-owner" });
    expect(entries[1]).toMatchObject({ kind: "circle", id: "team-1", emoji: "👩‍💻" });
  });

  it("keeps circles as one badge instead of expanding their members", () => {
    const entries = conversationShareEntries(conversation);

    expect(entries.filter(({ kind }) => kind === "circle")).toHaveLength(1);
  });

  it("skips grants whose related rows have not synced yet", () => {
    const entries = conversationShareEntries({
      memberId: "member-owner",
      member: null,
      sharedWithMembers: [{ id: "grant-1", memberId: "member-a", member: null }],
      sharedWithCircles: [{ id: "grant-2", teamId: "team-1", team: null }],
    } as never);

    expect(entries).toStrictEqual([{ kind: "member", id: "member-a", user: null }]);
  });
});

describe("conversationHasShares", () => {
  it("is true with any grant and false without", () => {
    expect(conversationHasShares(conversation)).toBe(true);
    expect(conversationHasShares({ sharedWithMembers: [], sharedWithCircles: [] } as never)).toBe(
      false,
    );
    expect(conversationHasShares({} as never)).toBe(false);
  });
});

describe("conversationSharedWithCount", () => {
  it("counts grants without the owner", () => {
    expect(conversationSharedWithCount(conversation)).toBe(3);
    expect(
      conversationSharedWithCount({ sharedWithMembers: [], sharedWithCircles: [] } as never),
    ).toBe(0);
    expect(conversationSharedWithCount({} as never)).toBe(0);
  });
});
