import type { DetectionRoom, SameRunCheck, StoryCreationCandidate } from "./types.ts";
import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
import { Array, Effect, Either, Option } from "effect";
import { loadJudgeStories, loadSourceLabels } from "#stories/assign/labels";
import { judgeDuplicates } from "#stories/themes/dedupeJudge";
import {
  applyDuplicateGroups,
  creationSources,
  dedupeCreationOf,
  liveRoomStories,
  mergeOverlappingCreations,
  needsDuplicateCheck,
} from "./dedupe.ts";
import { roomPrivacy } from "./judgeInput.ts";

interface LoadDedupeInputOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
  readonly storyIds: ReadonlyArray<string>;
}

export interface CheckSameRunCreationsOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

const loadDedupeInput = Effect.fn("stories.themes.dedupeInput")(function* ({
  organizationId,
  room,
  creations,
  storyIds,
}: LoadDedupeInputOptions) {
  const labels = yield* loadSourceLabels({
    organizationId,
    refs: Array.map(Array.flatMap(creations, creationSources), (unit) => ({
      sourceKey: unit.unitKey,
      kind: unit.kind,
      id: unit.sourceId,
    })),
  });
  const stories = yield* loadJudgeStories({
    organizationId,
    storyIds,
    gateKeys: [STORY_UNGATED_KEY, ...Option.toArray(room.gate)],
  });

  return {
    creations: Array.map(creations, (creation) => dedupeCreationOf(creation, labels)),
    stories,
  };
});

export const checkSameRunCreations = Effect.fn("stories.themes.sameRun")(function* ({
  organizationId,
  room,
  creations,
}: CheckSameRunCreationsOptions) {
  const guarded = mergeOverlappingCreations(creations);
  const stories = liveRoomStories(room);
  const unchecked: SameRunCheck = {
    creations: guarded,
    joins: [],
    merged: creations.length - guarded.length,
    costUsd: Option.none(),
    calls: 0,
  };

  if (!needsDuplicateCheck({ creations: guarded, stories })) return unchecked;

  const input = yield* loadDedupeInput({
    organizationId,
    room,
    creations: guarded,
    storyIds: Array.map(stories, ({ storyId }) => storyId),
  });
  const judged = yield* judgeDuplicates({
    organizationId,
    ...input,
    privacy: roomPrivacy(room.gate),
  }).pipe(
    Effect.map(Either.right),
    Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
  );

  if (Either.isLeft(judged)) {
    yield* Effect.logWarning(
      "Couldn't check a detection run's new stories against each other; creating them as proposed",
      {
        roomKey: room.roomKey,
        creations: guarded.length,
        reason: judged.left.reason,
        model: judged.left.model,
      },
    );

    return { ...unchecked, costUsd: Option.fromNullable(judged.left.costUsd), calls: 1 };
  }

  const applied = applyDuplicateGroups({
    creations: guarded,
    stories,
    groups: judged.right.groups,
  });
  const merged = creations.length - applied.creations.length;

  yield* Effect.annotateCurrentSpan({ "stories.detect.merged": merged });

  return {
    ...applied,
    merged,
    costUsd: Option.fromNullable(judged.right.costUsd),
    calls: 1,
  } satisfies SameRunCheck;
});
