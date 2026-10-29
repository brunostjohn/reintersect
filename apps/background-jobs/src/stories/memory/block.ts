import type {
  BlockEditHistory,
  BlockEditMemoriesOptions,
  BlockEditMemory,
  StorySteerStamp,
} from "./types.ts";
import { sourceKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { currentStoryEditMemories } from "./retract.ts";

const STEER_ORDER = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: StorySteerStamp) => createdAt),
  Order.mapInput(Order.string, ({ id }: StorySteerStamp) => id),
);

const NEWEST_FIRST = Order.reverse(
  Order.mapInput(STEER_ORDER, ({ steer }: BlockEditMemory) => steer),
);

const steerBefore = Order.lessThan(STEER_ORDER);

export const NO_BLOCK_HISTORY: BlockEditHistory = { older: [], blockedByNewer: false };

export const blockEditMemories = Effect.fn("stories.memory.blockEditMemories")(function* ({
  organizationId,
  steer,
}: BlockEditMemoriesOptions) {
  const db = yield* PrismaService;

  if (steer.blockId === null) return NO_BLOCK_HISTORY;

  const steers = yield* db.storySteer.findMany({
    where: { storyId: steer.storyId, blockId: steer.blockId, kind: "edit", id: { not: steer.id } },
    select: { id: true, createdAt: true, afterText: true },
  });

  if (!Array.isNonEmptyReadonlyArray(steers)) return NO_BLOCK_HISTORY;

  const memories = yield* currentStoryEditMemories({
    organizationId,
    steerIds: Array.map(steers, ({ id }) => id),
    citingStoryIds: [],
  });

  const steersById = HashMap.fromIterable(Array.map(steers, (row) => [row.id, row] as const));
  const editSourceKey = (storySteerId: string) =>
    sourceKey({ sourceKind: "storyEdit", storyId: steer.storyId, storySteerId });
  const edited = Array.filterMap(memories, (memory) =>
    Option.map(
      Array.findFirst(memory.provenance, ({ storySteerId, sourceKey: key }) =>
        pipe(
          Option.fromNullable(storySteerId),
          Option.filter((id) => key === editSourceKey(id)),
          Option.flatMap((id) => HashMap.get(steersById, id)),
        ),
      ),
      (source): BlockEditMemory => ({ id: memory.id, scopeKey: memory.scopeKey, steer: source }),
    ),
  );
  const [later, older] = Array.partition(edited, (memory) => steerBefore(memory.steer, steer));
  const emptiedLater = Array.some(
    steers,
    (row) => steerBefore(steer, row) && row.afterText === null,
  );

  return {
    older: Array.sort(older, NEWEST_FIRST),
    blockedByNewer: Array.isNonEmptyReadonlyArray(later) || emptiedLater,
  } satisfies BlockEditHistory;
});
