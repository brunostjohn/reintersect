import type { NarrowedSource } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, Record } from "effect";
import { STORY_REGATE_REF_CHUNK } from "./contract.ts";

export const narrowSourceRows = Effect.fn("stories.regate.narrowRows")(function* (
  sources: ReadonlyArray<NarrowedSource>,
) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    Record.values(Array.groupBy(sources, ({ gate }) => gate)),
    (group) =>
      Effect.forEach(
        Array.chunksOf(
          Array.map(group, ({ id }) => id),
          STORY_REGATE_REF_CHUNK,
        ),
        (ids) =>
          db.storySource.updateMany({
            where: { id: { in: ids } },
            data: gateColumns(Array.headNonEmpty(group).gate),
          }),
        { discard: true },
      ),
    { discard: true },
  );
});
