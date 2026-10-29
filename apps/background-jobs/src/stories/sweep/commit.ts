import type { CommitStoryUnitsOptions } from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { embedUnits } from "#stories/themes/embed";
import { upsertStoryUnits } from "#stories/units/upsert";

export const commitStoryUnits = Effect.fn("stories.sweep.commit")(function* ({
  organizationId,
  units,
}: CommitStoryUnitsOptions) {
  const scheduling = yield* StoryScheduling;

  if (!Array.isNonEmptyReadonlyArray(units)) return 0;

  const changed = yield* upsertStoryUnits(Array.map(units, ({ draft }) => draft));
  const rooms = HashMap.fromIterable(
    Array.map(units, ({ draft }) => [draft.sourceKey, draft.roomKey] as const),
  );

  yield* embedUnits({ units: changed, texts: units }).pipe(
    Effect.catchTag("EmbeddingError", () =>
      Effect.logWarning("Couldn't embed story units; the repair pass retries them", {
        organizationId,
        units: changed.length,
      }),
    ),
  );
  yield* scheduling.assignUnits({
    organizationId,
    units: Array.filterMap(changed, ({ sourceKey }) =>
      Option.map(HashMap.get(rooms, sourceKey), (roomKey) => ({ unitKey: sourceKey, roomKey })),
    ),
  });

  return changed.length;
});
