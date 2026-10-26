import type { ActivityRequestRecord, ActivityRow } from "@reintersect/effect/schema";
import type { ActivitySubjectRef, StoredActivity } from "./rows";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { knownActivityActorIds } from "./actors";
import { writeActivityRequestRecords } from "./requestRecords";
import { lockActivitySubjects } from "./rows";
import { writeActivityRows } from "./writeRows";

export interface ActivityRowChange {
  readonly before: ActivityRow;
  readonly after: ActivityRow;
  readonly now: number;
}

interface UpdateActivityRowsWhereOptions<E, R> {
  readonly lock?: ReadonlyArray<ActivitySubjectRef>;
  readonly select: Effect.Effect<ReadonlyArray<StoredActivity>, E, R>;
  readonly update: (row: ActivityRow) => ActivityRow;
  readonly recordsOf?: (change: ActivityRowChange) => ReadonlyArray<ActivityRequestRecord>;
}

export const updateActivityRowsWhere = Effect.fn("activity.rows.updateWhere")(function* <E, R>({
  lock = [],
  select,
  update,
  recordsOf = () => [],
}: UpdateActivityRowsWhereOptions<E, R>) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockActivitySubjects(lock);
      const existing = yield* select;

      const changes = Array.filterMap(existing, (stored) => {
        const row = update(stored.row);

        return JSON.stringify(row) === JSON.stringify(stored.row)
          ? Option.none()
          : Option.some({ stored, row });
      });
      const writes = Array.map(changes, ({ stored, row }) => ({ ...stored, row }));
      const knownActorIds = yield* knownActivityActorIds(writes);

      yield* writeActivityRows({ writes, knownActorIds, now });
      yield* writeActivityRequestRecords(
        Array.flatMap(changes, ({ stored, row }) =>
          recordsOf({ before: stored.row, after: row, now }),
        ),
      );

      return writes.length;
    }),
  );
});
