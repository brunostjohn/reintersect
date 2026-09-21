import { describe, expect, it } from "vitest";
import { memberReactionActor, teamReactionActor } from "$lib/components/reactions/reactionActors";

describe("reaction actors", () => {
  it("preserves the joined user for member reactions", () => {
    const user = {
      id: "user-1",
      name: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      image: "https://example.com/ada.png",
    };

    expect(
      memberReactionActor({
        id: "reaction-1",
        emoji: "🎉",
        member: { id: "member-1", user },
      }),
    ).toEqual({
      id: "reaction-1",
      userId: "user-1",
      memberId: "member-1",
      firstName: "Ada",
      lastName: "Lovelace",
      user,
    });
  });

  it("preserves a missing team reaction user without requiring a fallback lookup", () => {
    expect(
      teamReactionActor({
        id: "reaction-1",
        emoji: "🎉",
        createdByTeamMember: { member: { id: "member-1", user: null } },
      }),
    ).toEqual({
      id: "reaction-1",
      userId: undefined,
      memberId: "member-1",
      firstName: undefined,
      lastName: undefined,
      user: null,
    });
  });
});
