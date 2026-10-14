import { m } from "@reintersect/copy/messages";
import { profileName } from "@reintersect/effect/clientUtils";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import {
  groupDirectReactions,
  groupReactionActors,
  isCircleAgentReactionActor,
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

const EXTERNAL_ACTORS = {
  slack: {
    id: "actor-slack",
    kind: "external",
    displayName: "Jordan Lee",
    avatarUrl: "https://avatars.slack-edge.test/jordan.png",
    externalWorkspaceName: "Acme",
    sourcePeer: { kind: "slack", displayName: "Acme HQ", avatarUrl: null },
  },
  reintersect: {
    id: "actor-reintersect",
    kind: "external",
    displayName: "Dana Kim",
    externalWorkspaceName: null,
    sourcePeer: { kind: "reintersect", displayName: "Rocicorp", avatarUrl: null },
  },
} as const;

interface ExternalReactionOptions {
  id: string;
  emoji: string;
  peerKind: keyof typeof EXTERNAL_ACTORS;
  anchor?: unknown;
}

const externalReaction = ({
  id,
  emoji,
  peerKind,
  anchor = null,
}: ExternalReactionOptions): TeamReactionActorSource => ({
  id,
  emoji,
  anchor,
  actorId: EXTERNAL_ACTORS[peerKind].id,
  actor: EXTERNAL_ACTORS[peerKind],
});

interface AgentReactionOptions {
  id: string;
  emoji: string;
  anchor?: unknown;
}

const agentReaction = ({
  id,
  emoji,
  anchor = null,
}: AgentReactionOptions): TeamReactionActorSource => ({
  id,
  emoji,
  anchor,
  actorId: CIRCLE_AGENT_ACTOR_ID,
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

describe("circle agent reaction actors", () => {
  it("names the agent Reintersect instead of falling back to the reaction", () => {
    const actor = teamReactionActor(agentReaction({ id: "reaction-agent", emoji: "🎉" }));

    expect(actor).toEqual({
      id: "reaction-agent",
      actorId: CIRCLE_AGENT_ACTOR_ID,
      firstName: m.common_labels_reintersect(),
      lastName: null,
      user: null,
      anchorKeys: [],
      hasWholeReaction: true,
    });
    expect(profileName(actor)).toBe("Reintersect");
    expect(isCircleAgentReactionActor(actor)).toBe(true);
  });

  it("keeps member reactions as people", () => {
    const reaction = teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" });

    expect(isCircleAgentReactionActor(teamReactionActor(reaction))).toBe(false);
  });

  it("merges the agent's anchored rows into one actor beside the people", () => {
    const [group] = groupReactionActors(
      [
        agentReaction({ id: "reaction-agent-1", emoji: "👍", anchor: HELLO_ANCHOR }),
        teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
        agentReaction({ id: "reaction-agent-2", emoji: "👍", anchor: WORLD_ANCHOR }),
      ],
      teamReactionActor,
    );

    expect(group?.actors.map(({ actorId, memberId }) => actorId ?? memberId)).toEqual([
      CIRCLE_AGENT_ACTOR_ID,
      "ada",
    ]);
    expect(group?.actors[0]).toMatchObject({
      id: "reaction-agent-1",
      anchorKeys: ["0:hello", "6:world"],
      hasWholeReaction: false,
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

describe("external reaction actors", () => {
  it("names a Slack reactor with their workspace and keeps their Slack picture", () => {
    const actor = teamReactionActor(
      externalReaction({ id: "reaction-slack", emoji: "🎉", peerKind: "slack" }),
    );

    expect(profileName(actor)).toBe("Jordan Lee");
    expect(actor).toMatchObject({
      id: "reaction-slack",
      actorId: "actor-slack",
      user: null,
      anchorKeys: [],
      hasWholeReaction: true,
      external: {
        kind: "external",
        name: "Jordan Lee",
        subtitle: "Acme · Slack",
        avatarId: "actor-slack",
        avatar: { kind: "image", url: "https://avatars.slack-edge.test/jordan.png" },
      },
    });
    expect(actor.userId).toBeUndefined();
    expect(actor.memberId).toBeUndefined();
  });

  it("names a connected Reintersect reactor with the peer workspace and initials", () => {
    const actor = teamReactionActor(
      externalReaction({ id: "reaction-peer", emoji: "🎉", peerKind: "reintersect" }),
    );

    expect(profileName(actor)).toBe("Dana Kim");
    expect(actor.external).toMatchObject({
      name: "Dana Kim",
      subtitle: "Rocicorp",
      avatar: { kind: "initials" },
    });
  });

  it("keeps the circle agent as Reintersect when its actor row is loaded", () => {
    const actor = teamReactionActor({
      ...agentReaction({ id: "reaction-agent", emoji: "👍" }),
      actor: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    });

    expect(actor.external).toBeUndefined();
    expect(isCircleAgentReactionActor(actor)).toBe(true);
    expect(profileName(actor)).toBe("Reintersect");
  });

  it("counts external reactors beside members and merges one person's anchored rows", () => {
    const [group] = groupReactionActors(
      [
        externalReaction({ id: "reaction-slack-1", emoji: "👍", peerKind: "slack" }),
        teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
        externalReaction({ id: "reaction-peer", emoji: "👍", peerKind: "reintersect" }),
        externalReaction({
          id: "reaction-slack-2",
          emoji: "👍",
          peerKind: "slack",
          anchor: HELLO_ANCHOR,
        }),
      ],
      teamReactionActor,
    );

    expect(group?.actors.map((actor) => profileName(actor))).toEqual([
      "Jordan Lee",
      "ada",
      "Dana Kim",
    ]);
    expect(group?.actors[0]).toMatchObject({
      id: "reaction-slack-1",
      anchorKeys: ["0:hello"],
      hasWholeReaction: true,
    });
  });
});

describe("groupDirectReactions", () => {
  const person = (id: string, memberId: string, emoji: string) => ({
    id,
    emoji,
    member: { id: memberId, user: { id: `user-${memberId}`, firstName: memberId } },
  });

  it("puts Reintersect's reaction beside the people's on the same emoji", () => {
    const groups = groupDirectReactions({
      reactions: [person("reaction-1", "ada", "👍"), person("reaction-2", "kai", "🎉")],
      agentReactions: [{ id: "reaction-agent", emoji: "👍", actorId: CIRCLE_AGENT_ACTOR_ID }],
    });

    expect(
      groups.map(({ emoji, actors }) => [emoji, actors.map((actor) => profileName(actor))]),
    ).toStrictEqual([
      ["👍", ["ada", "Reintersect"]],
      ["🎉", ["kai"]],
    ]);
    expect(groups[0]?.actors[1]).toMatchObject({
      id: "reaction-agent",
      actorId: CIRCLE_AGENT_ACTOR_ID,
      user: null,
    });
  });

  it("shows a reaction only Reintersect left", () => {
    const groups = groupDirectReactions({
      reactions: [],
      agentReactions: [{ id: "reaction-agent", emoji: "🙏", actorId: CIRCLE_AGENT_ACTOR_ID }],
    });

    expect(groups.map(({ emoji, actors }) => [emoji, actors.length])).toStrictEqual([["🙏", 1]]);
  });

  it("reads as people only when the message has no row from Reintersect", () => {
    const reactions = [person("reaction-1", "ada", "👍")];

    expect(groupDirectReactions({ reactions })).toStrictEqual(
      groupReactionActors(reactions, memberReactionActor),
    );
    expect(
      groupDirectReactions({
        reactions,
        agentReactions: [{ id: "reaction-other", emoji: "👍", actorId: "actor-someone-else" }],
      }),
    ).toStrictEqual(groupReactionActors(reactions, memberReactionActor));
  });
});
