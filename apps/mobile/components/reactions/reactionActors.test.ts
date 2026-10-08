/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { TeamReactionActorSource } from "./reactionActors";
import { m } from "@reintersect/copy/messages";
import { groupReactionActors, memberReactionActor, teamReactionActor } from "./reactionActors";

jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "reintersect" }));
jest.mock("@reintersect/tiptap/isomorphic", () => {
  const { Schema } = require("effect");
  const TextAnchor = Schema.Struct({
    exact: Schema.String.pipe(Schema.minLength(1)),
    prefix: Schema.String,
    suffix: Schema.String,
    start: Schema.Int.pipe(Schema.nonNegative()),
  });

  return {
    decodeTextAnchor: Schema.decodeUnknownEither(TextAnchor),
    textAnchorKey: (anchor: { start: number; exact: string }) => `${anchor.start}:${anchor.exact}`,
  };
});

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

const agentReaction = (id: string, anchor: unknown = null): TeamReactionActorSource => ({
  id,
  emoji: "👍",
  anchor,
  actorId: "reintersect",
});

it("counts one person once when they have duplicate whole rows for an emoji", () => {
  const [group] = groupReactionActors(
    [
      teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
      teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍" }),
      teamReaction({ id: "reaction-3", memberId: "grace", emoji: "👍" }),
    ],
    teamReactionActor,
  );

  expect(group?.actors.map((actor) => actor.memberId)).toEqual(["ada", "grace"]);
});

it("folds a person's anchored rows into their single bar actor", () => {
  const [group] = groupReactionActors(
    [
      teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: HELLO_ANCHOR }),
      teamReaction({ id: "reaction-2", memberId: "ada", emoji: "👍" }),
      teamReaction({ id: "reaction-3", memberId: "ada", emoji: "👍", anchor: WORLD_ANCHOR }),
    ],
    teamReactionActor,
  );

  expect(group?.actors).toHaveLength(1);
  expect(group?.actors[0]).toMatchObject({
    id: "reaction-1",
    anchorKeys: ["0:hello", "6:world"],
    hasWholeReaction: true,
  });
});

it("marks an anchored-only reactor so the bar can say it was on highlighted text", () => {
  const [group] = groupReactionActors(
    [teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: HELLO_ANCHOR })],
    teamReactionActor,
  );

  expect(group?.actors[0]).toMatchObject({ anchorKeys: ["0:hello"], hasWholeReaction: false });
});

it("ignores undecodable anchors", () => {
  const [group] = groupReactionActors(
    [teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍", anchor: "not an anchor" })],
    teamReactionActor,
  );

  expect(group?.actors[0]).toMatchObject({ anchorKeys: [], hasWholeReaction: false });
});

it("merges the circle agent's rows into one Reintersect actor beside people", () => {
  const [group] = groupReactionActors(
    [
      agentReaction("reaction-agent-1", HELLO_ANCHOR),
      teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
      agentReaction("reaction-agent-2"),
    ],
    teamReactionActor,
  );

  expect(group?.actors.map((actor) => actor.actorId ?? actor.memberId)).toEqual([
    "reintersect",
    "ada",
  ]);
  expect(group?.actors[0]).toMatchObject({
    firstName: m.common_labels_reintersect(),
    anchorKeys: ["0:hello"],
    hasWholeReaction: true,
  });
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

it("maps a member reaction to a whole-target actor", () => {
  expect(
    memberReactionActor({
      id: "reaction-1",
      emoji: "🎉",
      member: { id: "member-1", user: { id: "user-1", firstName: "Ada", lastName: "Lovelace" } },
    }),
  ).toEqual({
    id: "reaction-1",
    userId: "user-1",
    memberId: "member-1",
    firstName: "Ada",
    lastName: "Lovelace",
    anchorKeys: [],
    hasWholeReaction: true,
  });
});

const externalReaction = (id: string, anchor: unknown = null): TeamReactionActorSource => ({
  id,
  emoji: "👍",
  anchor,
  actorId: "actor-aaron",
  actor: {
    id: "actor-aaron",
    kind: "external",
    displayName: "Aaron Boodman",
    avatarUrl: null,
    externalWorkspaceName: null,
    sourcePeer: { kind: "slack", displayName: "Rocicorp" },
  },
});

it("names an external reactor and merges their rows by actor id", () => {
  const [group] = groupReactionActors(
    [
      externalReaction("reaction-external-1", HELLO_ANCHOR),
      teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
      externalReaction("reaction-external-2"),
    ],
    teamReactionActor,
  );

  expect(group?.actors.map((actor) => actor.actorId ?? actor.memberId)).toEqual([
    "actor-aaron",
    "ada",
  ]);
  expect(group?.actors[0]).toMatchObject({
    firstName: "Aaron Boodman",
    anchorKeys: ["0:hello"],
    hasWholeReaction: true,
    external: {
      id: "actor-aaron",
      name: "Aaron Boodman",
      peerKind: "slack",
      subtitle: m.connect_authors_subtitle_slack({ workspace: "Rocicorp" }),
      workspaceName: "Rocicorp",
    },
  });
});

it("keeps a member reaction on the member path when its actor is not external", () => {
  const actor = teamReactionActor({
    ...teamReaction({ id: "reaction-1", memberId: "ada", emoji: "👍" }),
    actor: { id: "actor-ada", kind: "member", member: { id: "ada" } },
  });

  expect(actor).toMatchObject({ memberId: "ada" });
  expect(actor.external).toBeUndefined();
});
