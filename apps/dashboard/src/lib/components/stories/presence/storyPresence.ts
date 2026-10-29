import { StoryCaretUserSchema } from "@reintersect/tiptap-svelte";
import { Array, Option, pipe, Schema } from "effect";

export const STORY_PRESENCE_FACES = 3;

export const STORY_PRESENCE_LISTED = 20;

const AwarenessUserSchema = Schema.Struct({ user: StoryCaretUserSchema });

const decodeAwarenessUser = Schema.decodeUnknownOption(AwarenessUserSchema);

export interface StoryPresenceMember {
  readonly kind: "member";
  readonly memberId: string;
  readonly name: string;
}

export interface StoryPresenceAgent {
  readonly kind: "agent";
  readonly writing: boolean;
}

export type StoryPresenceEntry = StoryPresenceMember | StoryPresenceAgent;

export const storyPresenceKey = (entry: StoryPresenceEntry) =>
  entry.kind === "agent" ? "agent" : entry.memberId;

interface StoryPresenceOptions {
  readonly states: ReadonlyArray<unknown>;
  readonly viewerId: string;
}

export const storyPresence = ({ states, viewerId }: StoryPresenceOptions) => {
  const users = Array.filterMap(states, (state) =>
    Option.map(decodeAwarenessUser(state), ({ user }) => user),
  );
  const members = pipe(
    users,
    Array.filterMap((user) =>
      user.kind === "member" && user.memberId !== viewerId
        ? Option.some<StoryPresenceEntry>({
            kind: "member",
            memberId: user.memberId,
            name: user.name,
          })
        : Option.none(),
    ),
    Array.dedupeWith((a, b) => storyPresenceKey(a) === storyPresenceKey(b)),
  );
  const agents = Array.filter(users, (user) => user.kind === "agent");
  const agent = Array.match(agents, {
    onEmpty: () => [],
    onNonEmpty: (present) => [
      {
        kind: "agent" as const,
        writing: Array.some(present, (user) => user.kind === "agent" && user.writing),
      },
    ],
  });
  const agentWriting = Array.some(agent, ({ writing }) => writing);

  return agentWriting ? [...agent, ...members] : [...members, ...agent];
};
