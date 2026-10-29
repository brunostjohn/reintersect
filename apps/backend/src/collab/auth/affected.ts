import type { StoryAccessChange } from "#collab/auth/publish";
import type { CollabConnectionEntry } from "#collab/host/connections";
import { type Prisma, PrismaService } from "@reintersect/database";
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option, Schema } from "effect";
import { StoryRoomSchema } from "#collab/room";

export const locateStoryConnections = (entries: ReadonlyArray<CollabConnectionEntry>) =>
  Array.filterMap(entries, (entry) =>
    Option.map(
      Schema.decodeUnknownOption(StoryRoomSchema)(entry.connection.document.name),
      ({ storyId }) => ({ entry, storyId }),
    ),
  );

type StoryConnection = ReturnType<typeof locateStoryConnections>[number];

interface ReachedConnectionsOptions {
  readonly located: ReadonlyArray<StoryConnection>;
  readonly reach: Array<Prisma.StoryWhereInput>;
}

const reachedConnections = Effect.fn("collab.access.reachedStories")(function* ({
  located,
  reach,
}: ReachedConnectionsOptions) {
  const db = yield* PrismaService;

  const storyIds = Array.dedupe(Array.map(located, ({ storyId }) => storyId));

  yield* Effect.annotateCurrentSpan({ "collab.access.localStories": storyIds.length });

  if (!Array.isNonEmptyArray(storyIds)) return located;

  const reached = yield* db.story.findMany({
    where: { id: { in: storyIds }, OR: reach },
    select: { id: true },
  });
  const reachedIds = HashSet.fromIterable(Array.map(reached, ({ id }) => id));

  yield* Effect.annotateCurrentSpan({ "collab.access.reachedStories": HashSet.size(reachedIds) });

  return Array.filter(located, ({ storyId }) => HashSet.has(reachedIds, storyId));
});

export interface AffectedConnectionsOptions {
  readonly change: StoryAccessChange;
  readonly entries: ReadonlyArray<CollabConnectionEntry>;
}

export const affectedConnections = ({ change, entries }: AffectedConnectionsOptions) => {
  const located = locateStoryConnections(entries);

  return Match.valueTags(change, {
    member: ({ memberId }) =>
      Effect.succeed(Array.filter(located, ({ entry }) => entry.memberId === memberId)),
    story: ({ storyId }) =>
      Effect.succeed(Array.filter(located, (connection) => connection.storyId === storyId)),
    team: ({ teamId }) =>
      reachedConnections({
        located,
        reach: [
          { audienceTeamId: teamId },
          { doc: { is: { gates: { some: { gate: circleStoryGate(teamId) } } } } },
        ],
      }),
    agentChat: ({ agentConversationId }) =>
      reachedConnections({
        located,
        reach: [
          { audienceAgentConversationId: agentConversationId },
          { doc: { is: { gates: { some: { gate: agentChatStoryGate(agentConversationId) } } } } },
        ],
      }),
  });
};
