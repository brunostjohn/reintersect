import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export type TypingProfilesState = "complete" | "loading" | "error";

interface TyperProfile {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
}

const PROFILES: ReadonlyArray<TyperProfile> = [
  { id: "member-kai", firstName: "Kai", lastName: "Brennan" },
  { id: "member-mira", firstName: "Mira", lastName: "Santos" },
  { id: "member-ada", firstName: "Ada", lastName: "Okafor" },
];

export const STORY_TYPERS = {
  one: ["member-kai"],
  several: ["member-kai", "member-mira", "member-ada"],
  agent: [CIRCLE_AGENT_ACTOR_ID],
  agentAndOne: [CIRCLE_AGENT_ACTOR_ID, "member-kai"],
  none: [],
} satisfies Record<string, ReadonlyArray<string>>;

export type StoryTypers = keyof typeof STORY_TYPERS;

const decodeTypers = Schema.decodeUnknownOption(
  Schema.Struct({ typers: Schema.Array(Schema.String) }),
);

const profileRow = ({ id, firstName, lastName }: TyperProfile) => ({
  id,
  user: { firstName, lastName, image: null, imageTransformedAt: null },
});

export const TYPERS_MEMBERS_QUERY = "people.typersMembers";

export const typersMembersView = (
  args: unknown,
  state: TypingProfilesState = "complete",
): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };

  const typers = Option.match(decodeTypers(args), {
    onNone: (): ReadonlyArray<string> => [],
    onSome: (decoded) => decoded.typers,
  });

  return {
    current: Array.map(
      Array.filter(PROFILES, (profile) => typers.includes(profile.id)),
      profileRow,
    ),
    details: COMPLETE,
  };
};
