import type { MemoryScope } from "#schema/index";
import { PrismaService } from "@reintersect/database";
import { Effect, Array as EffectArray, pipe } from "effect";
import { scopeKey } from "#schema/index";
import { MEMORY_ENTITY_ALIAS_NAME_LIMIT, MEMORY_QUERY_ENTITY_MAX } from "./constants";

export interface FindAliasCanonicalsOptions {
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface AliasCanonical {
  readonly alias: string;
  readonly canonical: string;
}

export const findAliasCanonicals = Effect.fn("agentMemory.findAliasCanonicals")(function* ({
  names,
  organizationId,
  scopes,
}: FindAliasCanonicalsOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 || scopes.length === 0) return EffectArray.empty<AliasCanonical>();

  const rows = yield* db.agentMemoryEntityAlias.findMany({
    where: {
      organizationId,
      scopeKey: { in: scopes.map(scopeKey) },
      aliasNormalized: { in: [...names] },
    },
    select: { aliasNormalized: true, canonicalNormalized: true },
    orderBy: { createdAt: "desc" },
    take: MEMORY_QUERY_ENTITY_MAX,
  });

  return pipe(
    rows,
    EffectArray.map(
      ({ aliasNormalized, canonicalNormalized }): AliasCanonical => ({
        alias: aliasNormalized,
        canonical: canonicalNormalized,
      }),
    ),
    EffectArray.dedupeWith(
      (left, right) => left.alias === right.alias && left.canonical === right.canonical,
    ),
  );
});

export interface FindEntityAliasesOptions {
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
}

export interface EntityAliasName {
  readonly alias: string;
  readonly canonicalName: string;
}

export const findEntityAliases = Effect.fn("agentMemory.findEntityAliases")(function* ({
  names,
  organizationId,
  scopes,
}: FindEntityAliasesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 || scopes.length === 0) return EffectArray.empty<EntityAliasName>();

  const rows = yield* db.agentMemoryEntityAlias.findMany({
    where: {
      organizationId,
      scopeKey: { in: scopes.map(scopeKey) },
      canonicalNormalized: { in: [...names] },
    },
    select: { alias: true, aliasNormalized: true, canonicalName: true, canonicalNormalized: true },
    orderBy: { createdAt: "asc" },
    take: MEMORY_ENTITY_ALIAS_NAME_LIMIT,
  });

  return pipe(
    rows,
    EffectArray.dedupeWith(
      (left, right) =>
        left.aliasNormalized === right.aliasNormalized &&
        left.canonicalNormalized === right.canonicalNormalized,
    ),
    EffectArray.map(({ alias, canonicalName }): EntityAliasName => ({ alias, canonicalName })),
  );
});
