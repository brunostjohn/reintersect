import type { RetractStoryMemoriesOptions, StoryEditMemoriesOptions } from "./types.ts";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MEMORY_SCOPE_SELECT } from "#stories/regate/memoryScope";
import { STORY_MEMORY_JOB_OPTIONS } from "./contract.ts";

export const storyProvenanceFrom = ({
  steerIds,
  citingStoryIds,
}: Pick<StoryEditMemoriesOptions, "steerIds" | "citingStoryIds">) => [
  { storySteerId: { in: [...steerIds] } },
  { storyId: { in: [...citingStoryIds] }, storySteerId: null },
];

export const currentStoryEditMemories = Effect.fn("stories.memory.currentStoryEditMemories")(
  function* ({ organizationId, steerIds, citingStoryIds }: StoryEditMemoriesOptions) {
    const db = yield* PrismaService;

    return yield* db.agentMemory.findMany({
      where: {
        ...AGENT_MEMORY_CURRENT_WHERE,
        organizationId,
        provenance: {
          some: {
            sourceKind: "storyEdit",
            OR: storyProvenanceFrom({ steerIds, citingStoryIds }),
          },
        },
      },
      select: {
        id: true,
        scopeKey: true,
        ...MEMORY_SCOPE_SELECT,
        provenance: {
          where: { sourceKind: "storyEdit" },
          select: { storySteerId: true, sourceKey: true },
        },
      },
    });
  },
);

export const retractStoryMemories = Effect.fn("stories.memory.retract")(function* ({
  organizationId,
  memoryIds,
}: RetractStoryMemoriesOptions) {
  const schedule = yield* BackgroundJobs;

  const distinct = Array.dedupe(memoryIds);

  yield* schedule("retract-memories", {
    payload: { organizationId, memoryIds: distinct },
    ...STORY_MEMORY_JOB_OPTIONS,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(distinct)));

  return distinct.length;
});
