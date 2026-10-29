import type {
  DistillLine,
  DistillStory,
  GuidancePlan,
  GuidanceWritten,
  LineMemoryChanges,
} from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { currentStoryEditMemories, retractStoryMemories } from "#stories/memory/retract";

export const distilledMemoryKeyPrefix = (steerId: string) => `storyEdit:${steerId}:`;

export interface LineMemoryChangesOptions {
  readonly lines: ReadonlyArray<DistillLine>;
  readonly plan: GuidancePlan;
  readonly written: Pick<GuidanceWritten, "updatedIds" | "retiredIds">;
}

export const lineMemoryChanges = ({ lines, plan, written }: LineMemoryChangesOptions) => {
  const byId = HashMap.fromIterable(Array.map(lines, (line) => [line.id, line] as const));
  const factLine = (id: string) =>
    Option.filter(HashMap.get(byId, id), ({ kind }) => kind === "fact");
  const retired = Array.filterMap(written.retiredIds, factLine);
  const refreshed = Array.filterMap(plan.updates, (update) =>
    Option.map(
      Option.all({
        line: Option.flatMap(
          Option.liftPredicate(update.id, (id) => Array.contains(written.updatedIds, id)),
          factLine,
        ),
        steerId: update.contradictedBy,
      }),
      ({ line, steerId }) => ({ line, request: { steerId, text: update.text } }),
    ),
  );

  return {
    retractSteerIds: Array.dedupe([
      ...Array.flatMap(retired, ({ steerIds }) => steerIds),
      ...Array.flatMap(refreshed, ({ line }) => line.steerIds),
    ]),
    requests: Array.dedupeWith(
      [...plan.memoryFacts, ...Array.map(refreshed, ({ request }) => request)],
      (left, right) => left.steerId === right.steerId,
    ),
  } satisfies LineMemoryChanges;
};

export interface RetireLineMemoriesOptions {
  readonly story: DistillStory;
  readonly steerIds: ReadonlyArray<string>;
}

interface StoryEditSourceKey {
  readonly storySteerId: string | null;
  readonly sourceKey: string;
}

const writtenWithText = ({ storySteerId, sourceKey }: StoryEditSourceKey) =>
  Option.exists(Option.fromNullable(storySteerId), (steerId) =>
    sourceKey.startsWith(distilledMemoryKeyPrefix(steerId)),
  );

export const retireLineMemories = Effect.fn("stories.distill.retireLineMemories")(function* ({
  story,
  steerIds,
}: RetireLineMemoriesOptions) {
  const { organizationId } = story;

  if (!Array.isNonEmptyReadonlyArray(steerIds)) return 0;

  const memories = yield* currentStoryEditMemories({
    organizationId,
    steerIds,
    citingStoryIds: [],
  });
  const memoryIds = Array.filterMap(memories, ({ id, provenance }) =>
    Option.liftPredicate(id, () => Array.some(provenance, writtenWithText)),
  );
  const skipped = (error: { readonly _tag: string }) =>
    Effect.as(
      Effect.logWarning("Couldn't retract the memories of a retired story fact", {
        storyId: story.storyId,
        memories: memoryIds.length,
        error: error._tag,
      }),
      0,
    );

  return yield* retractStoryMemories({ organizationId, memoryIds }).pipe(
    Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }),
  );
});
