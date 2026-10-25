import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, Option, pipe } from "effect";

export const SAME_PERSON_NAMES_MAX = 20;

export interface SamePersonNamesOptions {
  readonly organizationId: string;
  readonly names: EffectArray.NonEmptyReadonlyArray<string>;
}

export const samePersonNames = Effect.fn("agentMemory.samePersonNames")(function* ({
  organizationId,
  names,
}: SamePersonNamesOptions) {
  const db = yield* PrismaService;

  const linked = yield* db.agentMemoryEntity.findMany({
    where: { organizationId, normalizedName: { in: [...names] }, personId: { not: null } },
    select: { personId: true },
    distinct: ["personId"],
    take: SAME_PERSON_NAMES_MAX,
  });
  const direct = pipe(
    linked,
    EffectArray.filterMap(({ personId }) => Option.fromNullable(personId)),
  );

  if (!EffectArray.isNonEmptyReadonlyArray(direct)) return names;

  const persons = yield* db.person.findMany({
    where: { organizationId, id: { in: direct } },
    select: { id: true, mergedIntoId: true },
  });
  const canonical = EffectArray.dedupe(
    EffectArray.map(persons, ({ id, mergedIntoId }) => mergedIntoId ?? id),
  );
  const family = yield* db.person.findMany({
    where: { organizationId, OR: [{ id: { in: canonical } }, { mergedIntoId: { in: canonical } }] },
    select: { id: true },
  });
  const spelled = yield* db.agentMemoryEntity.findMany({
    where: { organizationId, personId: { in: EffectArray.map(family, ({ id }) => id) } },
    select: { normalizedName: true },
    distinct: ["normalizedName"],
    take: SAME_PERSON_NAMES_MAX,
  });

  yield* Effect.annotateCurrentSpan({
    "memory.same_person.persons": family.length,
    "memory.same_person.names": spelled.length,
  });

  return EffectArray.dedupe(
    EffectArray.appendAll(
      names,
      EffectArray.map(spelled, ({ normalizedName }) => normalizedName),
    ),
  );
});
