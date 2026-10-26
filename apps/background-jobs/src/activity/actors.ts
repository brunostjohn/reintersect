import type { StoredActivity } from "./rows";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";

const actorIdsOf = ({ row, placement }: StoredActivity) =>
  pipe(
    Array.appendAll(
      Array.map(row.reasons, ({ actorId }) => actorId),
      Array.map(row.openRequests, ({ actorId }) => actorId),
    ),
    Array.append(placement.reasonActorId),
    Array.filterMap(Option.fromNullable),
  );

export const knownActivityActorIds = Effect.fn("activity.knownActors")(function* (
  writes: ReadonlyArray<StoredActivity>,
) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(Array.flatMap(writes, actorIdsOf));

  if (Array.isEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const members = yield* db.member.findMany({ where: { id: { in: ids } }, select: { id: true } });

  return HashSet.fromIterable(Array.map(members, ({ id }) => id));
});
