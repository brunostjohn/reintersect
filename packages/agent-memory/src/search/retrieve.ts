import type { MultiSearchQuery, RecordAny } from "meilisearch";
import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit, MemoryHop, RetrievedMemory } from "./types";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { Clock, Effect, Array as EffectArray, HashSet, Option, pipe, Schema } from "effect";
import { normalizeEntityName } from "#schema/index";
import {
  MEMORY_ENTITY_QUERY_HIT_LIMIT,
  MEMORY_HOP_SCORE_PENALTY,
  MEMORY_KEYWORD_LEG_HIT_LIMIT,
  MEMORY_KEYWORD_LEG_SCORE_PENALTY,
  MEMORY_RETRIEVAL_LIMIT,
} from "./constants";
import { confirmQueryEntities, queryEntityCandidates, resolveExplicitEntity } from "./entityQuery";
import { expandMemoryHop, memoryHopJoined, memoryHopUnchanged } from "./hop";
import { hydrateMemoryHits } from "./hydrate";
import { buildEntityRetrievalQuery, buildJoinEntityQuery, buildRetrievalQuery } from "./queries";
import { mergeMemoryHits, penaliseMemoryHits } from "./ranking";
import { decodeIndexedMemoryHits } from "./types";

const MILLIS_PER_SECOND = 1000;

const decodeJoinEntityHits = Schema.decodeUnknown(
  Schema.Array(Schema.Struct({ id: Schema.String })),
);

export interface RetrieveMemoriesOptions {
  readonly confirmedEntities?: ReadonlyArray<string>;
  readonly entity?: string;
  readonly entityIndex?: boolean;
  readonly excludeKept?: boolean;
  readonly hops?: MemoryHop;
  readonly keywordOnly: boolean;
  readonly limit?: number;
  readonly query: string;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

const requestedEntity = (entity: string | undefined) =>
  pipe(Option.fromNullable(entity), Option.map(normalizeEntityName));

const entityHitCount = (lists: ReadonlyArray<ReadonlyArray<IndexedMemoryHit>>) =>
  pipe(
    EffectArray.get(lists, 1),
    Option.map((hits) => hits.length),
    Option.getOrElse(() => 0),
  );

export const retrieveMemories = Effect.fn("agentMemory.retrieve")(function* ({
  confirmedEntities,
  entity,
  entityIndex = true,
  excludeKept = false,
  hops = 0,
  keywordOnly,
  limit = MEMORY_RETRIEVAL_LIMIT,
  query,
  scopes,
  subject,
}: RetrieveMemoriesOptions) {
  const meilisearch = yield* MeilisearchService;

  if (scopes.length === 0) return EffectArray.empty<RetrievedMemory>();

  const requested = requestedEntity(entity);

  if (Option.exists(requested, (name) => name.length === 0)) {
    return EffectArray.empty<RetrievedMemory>();
  }

  const nowMillis = yield* Clock.currentTimeMillis;
  const nowEpochSeconds = Math.floor(nowMillis / MILLIS_PER_SECOND);
  const resolved = yield* Option.match(requested, {
    onNone: () => Effect.succeed(EffectArray.empty<string>()),
    onSome: (name) =>
      resolveExplicitEntity({
        entityIndex,
        keywordOnly,
        name,
        organizationId: subject.orgId,
        scopes,
      }),
  });
  const confirmed = yield* Option.match(requested, {
    onSome: () => Effect.succeed(resolved),
    onNone: () =>
      Option.match(Option.fromNullable(confirmedEntities), {
        onSome: (names) => Effect.succeed(names),
        onNone: () =>
          confirmQueryEntities({
            entityIndex,
            keywordOnly,
            names: queryEntityCandidates(query),
            organizationId: subject.orgId,
            scopes,
          }),
      }),
  });

  const searchHits = (search: MultiSearchQuery) =>
    meilisearch.multiSearch<RecordAny>({ queries: [search] }).pipe(
      Effect.map((response) =>
        pipe(
          EffectArray.head(response.results),
          Option.map((result) => result.hits),
          Option.getOrElse(() => EffectArray.empty<RecordAny>()),
        ),
      ),
    );
  const runQuery = (search: MultiSearchQuery) =>
    searchHits(search).pipe(Effect.flatMap(decodeIndexedMemoryHits));
  const shared = { keywordOnly, nowEpochSeconds, orgId: subject.orgId, query, scopes };
  const bestEffort = <E, R>(
    leg: Effect.Effect<ReadonlyArray<IndexedMemoryHit>, E, R>,
    message: string,
  ) =>
    leg.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning(message, { cause }).pipe(
          Effect.as(EffectArray.empty<IndexedMemoryHit>()),
        ),
      ),
    );
  const base = runQuery(buildRetrievalQuery({ ...shared, entities: resolved }));
  const entityLeg =
    Option.isSome(requested) || confirmed.length === 0
      ? []
      : [
          bestEffort(
            runQuery(buildEntityRetrievalQuery({ ...shared, entities: confirmed })),
            "Could not narrow memory retrieval by entity",
          ),
        ];
  const keywordLeg = keywordOnly
    ? Effect.succeed(EffectArray.empty<IndexedMemoryHit>())
    : bestEffort(
        runQuery({
          ...buildRetrievalQuery({ ...shared, entities: resolved, keywordOnly: true }),
          limit: MEMORY_KEYWORD_LEG_HIT_LIMIT,
        }).pipe(Effect.map((hits) => penaliseMemoryHits(hits, MEMORY_KEYWORD_LEG_SCORE_PENALTY))),
        "Could not run the keyword memory search beside the hybrid one",
      );
  const seeds = Option.isSome(requested) ? resolved : confirmed;
  const joined = hops === 1 && seeds.length > 0;
  const joinThroughEntities = Effect.gen(function* () {
    const entities = yield* searchHits(
      buildJoinEntityQuery({ orgId: subject.orgId, scopes, seeds }),
    ).pipe(Effect.flatMap(decodeJoinEntityHits));

    yield* Effect.annotateCurrentSpan("memory.hop_join_entities", entities.length);

    if (entities.length === 0) return EffectArray.empty<IndexedMemoryHit>();

    const hits = yield* runQuery({
      ...buildRetrievalQuery({
        ...shared,
        entityIds: EffectArray.map(entities, ({ id }) => id),
        keywordOnly: true,
        query: EffectArray.join(seeds, " "),
      }),
      limit: MEMORY_ENTITY_QUERY_HIT_LIMIT,
    });

    return penaliseMemoryHits(hits, MEMORY_HOP_SCORE_PENALTY);
  });
  const joinLeg = joined
    ? bestEffort(
        joinThroughEntities,
        "Could not follow the memory graph through the entities index",
      )
    : Effect.succeed(EffectArray.empty<IndexedMemoryHit>());
  const searches = [base, ...entityLeg];

  const [lists, keywordHits, joinHits] = yield* Effect.all(
    [Effect.all(searches, { concurrency: "unbounded" }), keywordLeg, joinLeg],
    { concurrency: "unbounded" },
  );
  const baseHits = pipe(
    EffectArray.head(lists),
    Option.getOrElse(() => EffectArray.empty<IndexedMemoryHit>()),
  );

  yield* Effect.when(
    Effect.logWarning(
      "Hybrid memory search returned nothing while the keyword search found hits; the embedder probably failed",
    ),
    () => !keywordOnly && baseHits.length === 0 && keywordHits.length > 0,
  );

  const merged = mergeMemoryHits([...lists, keywordHits]);
  const serialHop =
    hops === 1 && !joined
      ? expandMemoryHop({
          confirmed,
          hop0: merged,
          limit,
          nowMillis,
          runQuery,
          scopes,
          shared,
          subject,
        })
      : Effect.succeed(memoryHopUnchanged(merged, "off"));
  const hop = joined ? memoryHopJoined({ hop0: merged, joinHits, limit }) : yield* serialHop;

  yield* Effect.annotateCurrentSpan({
    "memory.query_entity_count": confirmed.length,
    "memory.entity_hits": entityHitCount(lists),
    "memory.entity_unresolved": Option.isSome(requested) && resolved.length === 0 ? 1 : 0,
    "memory.base_hits": baseHits.length,
    "memory.keyword_hits": keywordHits.length,
    "memory.embedding_failure_suspected":
      !keywordOnly && baseHits.length === 0 && keywordHits.length > 0 ? 1 : 0,
    "memory.merged_hits": merged.length,
    "memory.hops": hops,
    "memory.hop_skipped": hop.skipped,
    "memory.hop_seed_entities": hop.seeds,
    "memory.hop_neighbours": hop.neighbours,
    "memory.hop_hits": hop.hopHits,
    "memory.hop_new_hits": HashSet.size(hop.hopOnlyIds),
    "memory.hop_ms": hop.hopMs,
  });

  return yield* hydrateMemoryHits({
    excludeKept,
    hits: hop.hits,
    hopOnlyIds: hop.hopOnlyIds,
    limit,
    nowMillis,
    queryEntities: confirmed,
    scopes,
    subject,
  });
});
