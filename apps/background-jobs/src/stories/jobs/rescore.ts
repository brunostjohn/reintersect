import type {
  CandidateStory,
  CascadeOutcome,
  RoomVectors,
  VoteRoom,
  WindowSignal,
} from "#stories/assign/types";
import type { RescorePooledUnitsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  StoryGateSchema,
} from "@reintersect/effect/schema";
import {
  Array,
  Clock,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Option,
  pipe,
  Record,
  Schema,
} from "effect";
import { loadCandidateStories } from "#stories/assign/candidates";
import { runAssignCascade } from "#stories/assign/cascade";
import { crossRoomKeysOf, loadCrossRooms } from "#stories/assign/crossRooms";
import { mergeWindowSignals } from "#stories/assign/decide";
import { anchorKeysOf, loadRoomEdges } from "#stories/assign/neighborhood";
import { whenAny } from "#stories/assign/rows";
import { STORY_DETECTION_HORIZON } from "#stories/themes/room";
import { STORY_ASSIGN_CHUNK } from "./contract.ts";
import { awaitStoryRoom } from "./limits.ts";

const RESCORE_ROOM_CONCURRENCY = 4;

const readsThroughCircles = (roomKey: string) =>
  Option.exists(Schema.decodeUnknownOption(StoryGateSchema)(roomKey), (gate) =>
    ParsedStoryGate.$match(parseStoryGate(gate), {
      Circle: () => false,
      Pair: () => true,
      AgentChat: () => true,
      Member: () => false,
    }),
  );

const mayReach = (roomKey: string, targets: ReadonlyArray<CandidateStory>) =>
  Array.some(targets, ({ audience }) =>
    StoryAudience.$match(audience, {
      Workspace: () => true,
      Gated: ({ gate }) =>
        gate === roomKey ||
        (ParsedStoryGate.$is("Circle")(parseStoryGate(gate)) && readsThroughCircles(roomKey)),
    }),
  );

interface RescoreRoomOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly unitKeys: ReadonlyArray<string>;
  readonly storyIds: ReadonlyArray<string>;
  readonly crossRooms: HashMap.HashMap<string, RoomVectors>;
  readonly nowMs: number;
}

const rescoreRoom = Effect.fn("stories.jobs.rescoreRoom")(function* ({
  organizationId,
  roomKey,
  unitKeys,
  storyIds,
  crossRooms,
  nowMs,
}: RescoreRoomOptions) {
  yield* awaitStoryRoom(organizationId, roomKey);

  const candidates = yield* loadCandidateStories({ organizationId, roomKey });

  if (!Array.some(candidates, ({ storyId }) => Array.contains(storyIds, storyId)))
    return Array.empty<CascadeOutcome>();

  const own = yield* loadRoomEdges({
    organizationId,
    roomKey,
    unitKeys,
    anchorKeys: anchorKeysOf(candidates),
    nowMs,
  });
  const voteRoom = { ...own, crossRooms: HashMap.remove(crossRooms, roomKey) } satisfies VoteRoom;

  return yield* Effect.forEach(Array.chunksOf(unitKeys, STORY_ASSIGN_CHUNK), (chunk) =>
    runAssignCascade({
      organizationId,
      roomKey,
      unitKeys: chunk,
      onlyStoryIds: storyIds,
      voteRoom,
    }),
  );
}, Effect.scoped);

export const rescorePooledUnits = Effect.fn("stories.jobs.rescorePooledUnits")(function* ({
  organizationId,
  roomKey,
  storyIds,
}: RescorePooledUnitsOptions) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const units = yield* db.storyUnit.findMany({
    where: {
      organizationId,
      eligible: true,
      lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_DETECTION_HORIZON)) },
    },
    orderBy: [{ roomKey: "asc" }, { sourceKey: "asc" }],
    select: { sourceKey: true, roomKey: true },
  });
  const unitKeys = Array.map(units, ({ sourceKey }) => sourceKey);
  const held = yield* whenAny(
    unitKeys,
    db.storySource.findMany({
      where: { organizationId, state: "active", sourceKey: { in: unitKeys } },
      distinct: ["sourceKey"],
      select: { sourceKey: true },
    }),
  );
  const heldKeys = HashSet.fromIterable(Array.map(held, ({ sourceKey }) => sourceKey));
  const pooledByRoom = pipe(
    units,
    Array.filter(({ sourceKey }) => !HashSet.has(heldKeys, sourceKey)),
    Array.groupBy(({ roomKey: unitRoomKey }) => unitRoomKey),
    Record.map((rows) => Array.map(rows, ({ sourceKey }) => sourceKey)),
    Record.toEntries,
  );
  const detected = yield* loadCandidateStories({ organizationId, roomKey });
  const targets = Array.filter(
    detected,
    ({ storyId, state }) => state === "live" && Array.contains(storyIds, storyId),
  );
  const targetIds = Array.map(targets, ({ storyId }) => storyId);

  yield* Effect.annotateCurrentSpan({
    "stories.rescore.room": roomKey,
    "stories.rescore.stories": targetIds.length,
    "stories.rescore.rooms": pooledByRoom.length,
    "stories.rescore.pooled": unitKeys.length - HashSet.size(heldKeys),
  });

  if (!(Array.isNonEmptyReadonlyArray(targetIds) && Array.isNonEmptyReadonlyArray(pooledByRoom)))
    return Array.empty<WindowSignal>();

  const crossRooms = yield* loadCrossRooms({
    organizationId,
    roomKeys: crossRoomKeysOf(targets),
    anchorKeys: anchorKeysOf(detected),
    nowMs,
  });
  const outcomes = yield* Effect.forEach(
    Array.filter(pooledByRoom, ([unitRoomKey]) => mayReach(unitRoomKey, targets)),
    ([unitRoomKey, pooled]) =>
      rescoreRoom({
        organizationId,
        roomKey: unitRoomKey,
        unitKeys: pooled,
        storyIds: targetIds,
        crossRooms,
        nowMs,
      }),
    { concurrency: RESCORE_ROOM_CONCURRENCY },
  ).pipe(Effect.map(Array.flatten));

  yield* Effect.annotateCurrentSpan({
    "stories.rescore.assigned": Array.flatMap(outcomes, ({ assignments }) => assignments).length,
  });

  return mergeWindowSignals(Array.flatMap(outcomes, ({ windowSignals }) => windowSignals));
});
