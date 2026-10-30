import type { CandidateStory, RoomVectors } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, Option, pipe } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { STORY_DETECTION_SEMANTIC } from "#stories/themes/edges";
import { unitDirectionsOf } from "#stories/themes/knn";
import { cosineBaseline } from "#stories/themes/moments";
import { STORY_DETECTION_HORIZON } from "#stories/themes/room";
import { makeSlicedPause } from "#stories/themes/slices";
import { STORY_EMBEDDING_DIMENSIONS } from "#stories/themes/types";
import { audienceRoomKey } from "./rows.ts";

interface RoomUnitsWhereOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly nowMs: number;
  readonly anchorKeys: ReadonlyArray<string>;
}

export const roomUnitsWhere = ({
  organizationId,
  roomKey,
  nowMs,
  anchorKeys,
}: RoomUnitsWhereOptions) =>
  ({
    organizationId,
    roomKey,
    eligible: true,
    OR: [
      { lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_DETECTION_HORIZON)) } },
      { sourceKey: { in: [...anchorKeys] } },
    ],
  }) satisfies Prisma.StoryUnitWhereInput;

const loadRoomVectors = Effect.fn("stories.assign.roomVectors")(function* (
  where: Prisma.StoryUnitWhereInput,
) {
  const db = yield* PrismaService;
  const model = yield* storyEmbeddingModel;

  const rows = yield* db.storyUnit.findMany({
    where,
    select: { sourceKey: true, embedding: true, embeddingModel: true },
  });
  const pause = yield* makeSlicedPause;

  const units = Array.filterMap(rows, ({ sourceKey, embedding, embeddingModel }) =>
    Option.liftPredicate(
      { unitKey: sourceKey, vector: embedding },
      () => embeddingModel === model && embedding.length === STORY_EMBEDDING_DIMENSIONS,
    ),
  );
  const baseline = yield* cosineBaseline({
    units: unitDirectionsOf(units, STORY_EMBEDDING_DIMENSIONS),
    dimensions: STORY_EMBEDDING_DIMENSIONS,
    pause,
  });

  return {
    units,
    baseline: Option.filter(baseline, () => STORY_DETECTION_SEMANTIC.roomRelative),
  } satisfies RoomVectors;
});

export const crossRoomKeysOf = (stories: ReadonlyArray<CandidateStory>) =>
  pipe(
    stories,
    Array.filter(({ state }) => state === "live" || state === "dismissed"),
    Array.map(({ audience }): string => audienceRoomKey(audience)),
    Array.dedupe,
  );

interface LoadCrossRoomsOptions {
  readonly organizationId: string;
  readonly roomKeys: ReadonlyArray<string>;
  readonly anchorKeys: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const loadCrossRooms = Effect.fn("stories.assign.crossRooms")(function* ({
  organizationId,
  roomKeys,
  anchorKeys,
  nowMs,
}: LoadCrossRoomsOptions) {
  const rooms = yield* Effect.forEach(roomKeys, (targetRoomKey) =>
    Effect.map(
      loadRoomVectors(
        roomUnitsWhere({ organizationId, roomKey: targetRoomKey, nowMs, anchorKeys }),
      ),
      (room) => [targetRoomKey, room] as const,
    ),
  );

  yield* Effect.annotateCurrentSpan({ "stories.assign.cross_rooms": rooms.length });

  return HashMap.fromIterable<string, RoomVectors>(rooms);
});
