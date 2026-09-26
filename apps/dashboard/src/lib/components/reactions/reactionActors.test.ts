import { describe, expect, it } from "vitest";
import {
  groupReactionActors,
  memberReactionActor,
  type TeamReactionActorSource,
  teamReactionActor,
} from "$lib/components/reactions/reactionActors";

const HELLO_ANCHOR = { exact: "hello", prefix: "", suffix: " world", start: 0 };
const WORLD_ANCHOR = { exact: "world", prefix: "hello ", suffix: "", start: 6 };

interface TeamReactionOptions {
  id: string;
  memberId: string;
  emoji: string;
  anchor?: unknown;
}

const teamReaction = ({
  id,
  memberId,
  emoji,
  anchor = null,
}: TeamReactionOptions): TeamReactionActorSource => ({
  id,
  emoji,
  anchor,
  createdByTeamMember: {
    member: { id: memberId, user: { id: `user-${memberId}`, firstName: memberId } },
  },
});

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
      anchorKeys: [],
      hasWholeReaction: true,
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
      anchorKeys: [],
      hasWholeReaction: true,
    });
  });
});

describe("groupReactionActors", () => {
  it("merges two anchored rows of one person into one actor", () => {
    const [group] = groupReactionActors(
      [
        teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: HELLO_ANCHOR }),
        teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍", anchor: WORLD_ANCHOR }),
      ],
      teamReactionActor,
    );

    expect(group?.actors).toHaveLength(1);
    expect(group?.actors[0]).toMatchObject({
      id: "reaction-1",
      memberId: "ada",
      anchorKeys: ["0:hello", "6:world"],
      hasWholeReaction: false,
    });
  });

  it("marks a whole-target row with no anchor keys", () => {
    const [group] = groupReactionActors(
      [teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" })],
      teamReactionActor,
    );

    expect(group?.actors[0]).toMatchObject({ anchorKeys: [], hasWholeReaction: true });
  });

  it("combines a whole-target row and an anchored row of one person", () => {
    const [group] = groupReactionActors(
      [
        teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: HELLO_ANCHOR }),
        teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍" }),
      ],
      teamReactionActor,
    );

    expect(group?.actors).toHaveLength(1);
    expect(group?.actors[0]).toMatchObject({ anchorKeys: ["0:hello"], hasWholeReaction: true });
  });

  it("ignores undecodable anchors", () => {
    const [group] = groupReactionActors(
      [
        teamReaction({
          id: "reaction-1",
          memberId: "ada",
          emoji: "👍",
          anchor: { exact: "", start: -1 },
        }),
        teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍", anchor: "not an anchor" }),
      ],
      teamReactionActor,
    );

    expect(group?.actors[0]).toMatchObject({ anchorKeys: [], hasWholeReaction: false });
  });

  it("keeps first-seen order for emojis and people", () => {
    const groups = groupReactionActors(
      [
        teamReaction({ id: "reaction-1", memberId: "grace", emoji: "🔥" }),
        teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍" }),
        teamReaction({ id: "reaction-3", memberId: "ada", emoji: "🔥", anchor: HELLO_ANCHOR }),
        teamReaction({ id: "reaction-4", memberId: "grace", emoji: "🔥", anchor: WORLD_ANCHOR }),
      ],
      teamReactionActor,
    );

    expect(groups.map((group) => group.emoji)).toEqual(["🔥", "👍"]);
    expect(groups[0]?.actors.map((actor) => actor.memberId)).toEqual(["grace", "ada"]);
  });

  it("keeps two different people as two actors", () => {
    const [group] = groupReactionActors(
      [
        teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: HELLO_ANCHOR }),
        teamReaction({ id: "reaction-2", memberId: "grace", emoji: "👍", anchor: HELLO_ANCHOR }),
      ],
      teamReactionActor,
    );

    expect(group?.actors.map((actor) => actor.memberId)).toEqual(["ada", "grace"]);
  });
});
