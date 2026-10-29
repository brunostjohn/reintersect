import type { MeiliStoryDocument } from "@reintersect/effect/types";
import type { StoryDocumentPlan } from "./storyDocumentPlan";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { SyncStoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncStoryToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { filterEquals, filterExcludingIds } from "./filters";
import { loadStoryDocumentPlan } from "./storyDocumentPlan";
import { buildStoryDocuments } from "./storyDocuments";

const removeStoryDocuments = Effect.fn("meilisearch.removeStoryDocuments")(function* (
  storyId: string,
) {
  const meilisearch = yield* MeilisearchService;

  const task = yield* meilisearch.stories.deleteDocuments({
    filter: filterEquals("storyId", storyId),
  });
  yield* meilisearch.waitForTask(task.taskUid);
});

const replaceStoryDocuments = Effect.fn("meilisearch.replaceStoryDocuments")(function* (
  storyId: string,
  documents: ReadonlyArray<MeiliStoryDocument>,
) {
  const meilisearch = yield* MeilisearchService;

  const added = yield* meilisearch.stories.addDocuments(Array.fromIterable(documents));
  yield* meilisearch.waitForTask(added.taskUid);

  const stale = yield* meilisearch.stories.deleteDocuments({
    filter: filterExcludingIds(
      filterEquals("storyId", storyId),
      Array.map(documents, ({ id }) => id),
    ),
  });
  yield* meilisearch.waitForTask(stale.taskUid);
});

const indexStory = Effect.fn("meilisearch.indexStory")(function* (plan: StoryDocumentPlan) {
  const documents = yield* buildStoryDocuments(plan);

  if (!Array.isNonEmptyReadonlyArray(documents)) {
    return yield* removeStoryDocuments(plan.story.id);
  }

  yield* replaceStoryDocuments(plan.story.id, documents);
});

export const syncStoryToMeilisearch = Effect.fn("SyncStoryToMeilisearchJob.run")(function* ({
  storyId,
}: {
  readonly storyId: string;
}) {
  const plan = yield* loadStoryDocumentPlan(storyId);

  if (Option.isNone(plan)) return yield* removeStoryDocuments(storyId);

  yield* indexStory(plan.value).pipe(
    Effect.catchTags({
      StoryCollabNotConfiguredError: () =>
        Effect.logInfo(
          "Story collaboration isn't configured here; kept the story's search documents",
          { storyId },
        ),
      StoryCollabNotFoundError: () =>
        Effect.logWarning("The story has no document yet; kept its search documents", {
          storyId,
        }),
    }),
  );
});

export const SyncStoryToMeilisearch = implementJob(SyncStoryToMeilisearchDefinition, {
  run: syncStoryToMeilisearch,
});
