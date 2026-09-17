import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, HashMap, Option, pipe } from "effect";
import { normalizeEntityName } from "#schema/index";

export interface LinkMemberEntitiesOptions {
  readonly organizationId: string;
}

export interface LinkedMemberEntities {
  readonly linked: number;
  readonly memoryIds: ReadonlyArray<string>;
}

const NO_LINKS: LinkedMemberEntities = { linked: 0, memoryIds: [] };

export const linkMemberEntities = Effect.fn("agentMemory.linkMemberEntities")(function* ({
  organizationId,
}: LinkMemberEntitiesOptions) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { organizationId, deactivated: false },
    select: { id: true, user: { select: { name: true } } },
  });
  const membersByName = EffectArray.reduce(
    members,
    HashMap.empty<string, ReadonlyArray<string>>(),
    (map, member) => {
      const name = normalizeEntityName(member.user.name);

      return name.length === 0
        ? map
        : HashMap.modifyAt(map, name, (ids) =>
            Option.some([...Option.getOrElse(ids, () => EffectArray.empty<string>()), member.id]),
          );
    },
  );
  const unambiguous = pipe(
    HashMap.toEntries(membersByName),
    EffectArray.filterMap(([name, ids]) =>
      ids.length === 1 ? Option.some({ name, memberId: ids[0] ?? "" }) : Option.none(),
    ),
  );

  if (unambiguous.length === 0) return NO_LINKS;

  const linked = yield* Effect.forEach(
    unambiguous,
    ({ name, memberId }) =>
      Effect.gen(function* () {
        const rows = yield* db.agentMemoryEntity.findMany({
          where: { organizationId, type: "person", memberId: null, normalizedName: name },
          select: { id: true, memoryId: true },
        });

        if (rows.length === 0) return { count: 0, memoryIds: EffectArray.empty<string>() };

        yield* db.agentMemoryEntity.updateMany({
          where: { id: { in: rows.map(({ id }) => id) } },
          data: { memberId },
        });
        yield* db.agentMemoryEntityAlias.updateMany({
          where: { organizationId, memberId: null, canonicalNormalized: name },
          data: { memberId },
        });

        return { count: rows.length, memoryIds: rows.map(({ memoryId }) => memoryId) };
      }),
    { concurrency: 1 },
  );

  return {
    linked: EffectArray.reduce(linked, 0, (total, { count }) => total + count),
    memoryIds: pipe(
      linked,
      EffectArray.flatMap(({ memoryIds }) => memoryIds),
      EffectArray.dedupe,
    ),
  } satisfies LinkedMemberEntities;
});
