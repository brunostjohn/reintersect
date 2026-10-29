import { PrismaService } from "@reintersect/database";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { audienceOf, loadCandidateStories } from "#stories/assign/candidates";
import { whenAny } from "#stories/assign/rows";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { promotionTarget } from "./match.ts";
import { promoteStory } from "./promote.ts";
import { storyDetectionLockId } from "./room.ts";
import { PromotionOutcome } from "./types.ts";

export interface PromoteRoomStoriesOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly gate: Option.Option<StoryGate>;
}

export const promoteRoomStories = Effect.fn("stories.themes.promoteRoom")(function* ({
  organizationId,
  roomKey,
  gate,
}: PromoteRoomStoriesOptions) {
  const db = yield* PrismaService;

  const stories = yield* loadCandidateStories({ organizationId, roomKey });
  const live = Array.filter(stories, ({ state }) => state === "live");
  const workspaceStories = Array.filter(live, ({ audience }) =>
    StoryAudience.$is("Workspace")(audience),
  );
  const roomStories = Array.filter(live, ({ audience }) =>
    StoryAudience.$match(audience, {
      Workspace: () => false,
      Gated: (gated) => Option.contains(gate, gated.gate),
    }),
  );
  const matches = Array.filterMap(roomStories, (story) =>
    Option.map(promotionTarget({ story, workspaceStories }), ({ storyId }) => ({
      story,
      targetStoryId: storyId,
    })),
  );

  const agentMade = yield* whenAny(
    matches,
    db.story.findMany({
      where: {
        organizationId,
        id: { in: Array.map(matches, ({ story }) => story.storyId) },
        createdByKind: "agent",
      },
      select: { id: true },
    }),
  );
  const promotable = HashSet.fromIterable(Array.map(agentMade, ({ id }) => id));
  const [personMade, machineMade] = Array.partition(matches, ({ story }) =>
    HashSet.has(promotable, story.storyId),
  );

  yield* Effect.forEach(
    personMade,
    ({ story, targetStoryId }) =>
      Effect.logInfo("A person-created story matched a workspace story; promotion leaves it", {
        storyId: story.storyId,
        targetStoryId,
      }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "stories.promote.matched": matches.length,
    "stories.promote.person_created_skipped": personMade.length,
  });

  const promoted = yield* Effect.forEach(machineMade, ({ story, targetStoryId }) =>
    Effect.map(
      promoteStory({
        organizationId,
        story,
        target: { storyId: targetStoryId, audience: StoryAudience.Workspace() },
      }),
      (outcome) =>
        Option.map(Option.liftPredicate(outcome, PromotionOutcome.$is("Promoted")), (merged) => ({
          sourceStoryId: story.storyId,
          targetStoryId: merged.storyId,
        })),
    ),
  );
  const merges = Array.getSomes(promoted);

  yield* requestStorySearchSyncQuietly(Array.map(merges, ({ sourceStoryId }) => sourceStoryId));

  return Array.map(merges, ({ targetStoryId }) => targetStoryId);
});

export const promoteGatedRooms = Effect.fn("stories.themes.promoteGatedRooms")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const stories = yield* db.story.findMany({
    where: {
      organizationId,
      createdByKind: "agent",
      audienceKind: { not: "workspace" },
      dismissedAt: null,
      mergedIntoStoryId: null,
      archivedAt: null,
    },
    orderBy: { id: "asc" },
    select: {
      audienceKind: true,
      audienceTeamId: true,
      audiencePairAId: true,
      audiencePairBId: true,
      audienceAgentConversationId: true,
      audienceMemberId: true,
    },
  });
  const gates = pipe(
    Array.filterMap(stories, audienceOf),
    Array.filterMap((audience) =>
      StoryAudience.$match(audience, {
        Workspace: () => Option.none<StoryGate>(),
        Gated: ({ gate }) => Option.some(gate),
      }),
    ),
    Array.dedupe,
  );

  const promoted = yield* Effect.forEach(gates, (gate) =>
    Effect.scoped(
      Effect.zipRight(
        redis.synchronizedMutex(storyDetectionLockId(organizationId, gate)).awaitLock,
        promoteRoomStories({ organizationId, roomKey: gate, gate: Option.some(gate) }),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({ "stories.promote.gated_rooms": gates.length });

  return Array.flatten(promoted);
});
