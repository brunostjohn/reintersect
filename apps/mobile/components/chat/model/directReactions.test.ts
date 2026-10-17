/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  groupReactionActors,
  memberReactionActor,
  teamReactionActor,
} from "@/components/reactions/reactionActors";
import { groupDirectReactions, isCircleAgentReactionActor } from "./directReactions";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);

const person = (id: string, memberId: string, emoji: string) => ({
  id,
  emoji,
  member: { id: memberId, user: { id: `user-${memberId}`, firstName: memberId } },
});

describe("isCircleAgentReactionActor", () => {
  it("tells Reintersect's reaction from a person's", () => {
    expect(
      isCircleAgentReactionActor(
        teamReactionActor({ id: "reaction-agent", emoji: "👍", actorId: CIRCLE_AGENT_ACTOR_ID }),
      ),
    ).toBe(true);
    expect(
      isCircleAgentReactionActor(
        teamReactionActor({
          id: "reaction-1",
          emoji: "👍",
          createdByTeamMember: { member: { id: "ada", user: { id: "user-ada" } } },
        }),
      ),
    ).toBe(false);
  });
});

describe("groupDirectReactions", () => {
  it("puts Reintersect's reaction beside the people's on the same emoji", () => {
    const groups = groupDirectReactions({
      reactions: [person("reaction-1", "ada", "👍"), person("reaction-2", "kai", "🎉")],
      agentReactions: [{ id: "reaction-agent", emoji: "👍", actorId: CIRCLE_AGENT_ACTOR_ID }],
    });

    expect(
      groups.map(({ emoji, actors }) => [emoji, actors.map(({ firstName }) => firstName)]),
    ).toStrictEqual([
      ["👍", ["ada", "Reintersect"]],
      ["🎉", ["kai"]],
    ]);
    expect(groups[0]?.actors[1]).toMatchObject({
      id: "reaction-agent",
      actorId: CIRCLE_AGENT_ACTOR_ID,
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
