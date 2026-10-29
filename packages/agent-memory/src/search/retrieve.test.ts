import type { Hit, MultiSearchParams, MultiSearchQuery, RecordAny } from "meilisearch";
import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FORGOTTEN_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchError, MeilisearchSearchCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services/meilisearch";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Array as EffectArray, Layer, Option } from "effect";
import { COUNTERPART_FACT_TAG, COUNTERPART_PROMISE_TAG } from "#store/counterpartTags";
import {
  ENTITIES_INDEX_UID,
  MEMORIES_INDEX_UID,
  MEMORY_ENTITY_QUERY_HIT_LIMIT,
  MEMORY_JOIN_ENTITY_LIMIT,
  MEMORY_KEYWORD_LEG_HIT_LIMIT,
  MEMORY_RETRIEVAL_LIMIT,
  MEMORY_RETRIEVAL_OVER_FETCH,
} from "./constants";
import { retrieveMemories } from "./retrieve";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 1, 1, 9) / 1000);

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

const indexedHit = (id: string, overrides: Partial<IndexedMemoryHit>): IndexedMemoryHit => ({
  id,
  kind: "knowledge",
  scopeKind: "workspace",
  scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
  status: "current",
  text: "Indexed copy that hydration must replace",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: 0.5,
  ...overrides,
});

const retrieve = (subject: MemorySubject, scopes: ReadonlyArray<MemoryScope>, limit?: number) =>
  retrieveMemories({
    keywordOnly: true,
    limit,
    query: "how does the stack start",
    scopes,
    subject,
  });

const seedWorkspaceEntity = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryEntity.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
        memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
        name,
        normalizedName: name.toLowerCase(),
        type: "system",
      },
      select: { id: true },
    }),
  );

const entityFiltered = (filters: ReadonlyArray<string>) =>
  EffectArray.filter(filters, (filter) => filter.includes("entities IN"));

const narrowsByEntity = (params: MultiSearchParams) =>
  params.queries.some((query) => String(query.filter).includes("entities IN"));

const unreachableIndex = Effect.fail(
  new MeilisearchError({
    cause: new MeilisearchSearchCause({
      originalError: Option.none(),
      message: "Failed to search Meilisearch indexes",
    }),
  }),
);

const withFailingSearches = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  fails: (params: MultiSearchParams) => boolean,
) =>
  Effect.flatMap(MeilisearchService, (meilisearch) =>
    Effect.provideService(effect, MeilisearchService, {
      ...meilisearch,
      multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
        fails(params) ? unreachableIndex : meilisearch.multiSearch<Document>(params),
    }),
  );

const looksUpJoinEntities = (params: MultiSearchParams) =>
  params.queries.some((query) => query.indexUid === ENTITIES_INDEX_UID);

const joinsThroughEntities = (params: MultiSearchParams) =>
  params.queries.some((query) => String(query.filter).includes("entityIds IN"));

const JOIN_ENTITY_IDS = ["entity_postgres", "entity_replication"];

const joinEntityHits = JOIN_ENTITY_IDS.map((id) => ({ id }));

const joinRequest = (requests: ReadonlyArray<MultiSearchQuery>) =>
  requests.find((request) => String(request.filter).includes("entityIds IN"));

const withJoinLeg = <A, E, R>(effect: Effect.Effect<A, E, R>, hits: ReadonlyArray<RecordAny>) =>
  Effect.flatMap(MeilisearchService, (meilisearch) =>
    Effect.provideService(effect, MeilisearchService, {
      ...meilisearch,
      multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
        joinsThroughEntities(params)
          ? Effect.map(meilisearch.multiSearch<Document>(params), (response) => ({
              results: response.results.map((result) => ({
                ...result,
                hits: [...hits] as Hit<Document>[],
              })),
            }))
          : meilisearch.multiSearch<Document>(params),
    }),
  );

const withEmptyHybridLeg = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(MeilisearchService, (meilisearch) =>
    Effect.provideService(effect, MeilisearchService, {
      ...meilisearch,
      multiSearch: <Document extends RecordAny>(params: MultiSearchParams) =>
        Effect.map(meilisearch.multiSearch<Document>(params), (response) => ({
          results: response.results.map((result, index) =>
            params.queries[index]?.hybrid === undefined ? result : { ...result, hits: [] },
          ),
        })),
    }),
  );

const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

interface SeedCircleMemoryOptions {
  readonly kind: "knowledge" | "commitment";
  readonly tag: string;
  readonly text: string;
}

const seedCircleMemory = ({ kind, tag, text }: SeedCircleMemoryOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "circle",
        scopeKey: CIRCLE_SCOPE_KEY,
        teamId: ALL_HANDS_TEAM_ID,
        kind,
        text,
        tag,
        contentHash: `${tag}-content-hash`,
        extractionVersion: "test",
      },
      select: { id: true },
    }),
  );

const seedAppMemory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const app = yield* db.app.create({
    data: {
      slug: "tracker-memory",
      name: "Tracker",
      organizationId: REINTERSECT_ORG_ID,
      clientId: "client_tracker_memory",
    },
    select: { id: true },
  });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: {},
      manifestHash: "manifest-hash",
      accessDigest: "access-digest",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* db.appInstall.create({
    data: {
      appId: app.id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "Workspace",
      versionId: version.id,
    },
    select: { id: true },
  });

  return yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: "Ticket 42 tracks the billing migration",
      contentHash: "app-memory-content-hash",
      provenance: {
        create: {
          sourceKind: "app",
          sourceKey: `app:${install.id}:nonce`,
          appInstallId: install.id,
          externalUrl: "https://tracker.example.com/tickets/42",
          externalTitle: "Ticket 42",
          observedAt: new Date(Date.UTC(2026, 1, 1, 9)),
        },
      },
    },
    select: { id: true },
  });
});

const STORY_PASSAGE_URL = "https://app.example.com/stories/memory-story#block-b1";

const seedStoryMemory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      emoji: "🚀",
      title: "Launch",
      createdByKind: "agent",
    },
    select: { id: true },
  });

  return yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: "Launch: Ship it Monday with Fabia.",
      contentHash: "story-memory-content-hash",
      provenance: {
        create: {
          sourceKind: "storyEdit",
          sourceKey: "storyEdit:edit:memory-story-b1-1",
          storyId: story.id,
          storySteerId: "edit:memory-story-b1-1",
          externalUrl: STORY_PASSAGE_URL,
          authorMemberId: BRUNO_MEMBER_ID,
          observedAt: new Date(Date.UTC(2026, 1, 1, 9)),
        },
      },
    },
    select: { id: true },
  });
});

describe("retrieveMemories", () => {
  it.effect(
    "credits the story a person corrected a fact in",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const fact = yield* seedStoryMemory;

        yield* meilisearch.setSearchResponses([[indexedHit(fact.id, {})]]);

        const memories = yield* retrieve(FABIA, [WORKSPACE_SCOPE]);

        expect(memories.map(({ id }) => id)).toStrictEqual([fact.id]);
        expect(memories[0]?.sources).toStrictEqual([
          { kind: "story", permalink: STORY_PASSAGE_URL, label: "Story · 🚀 Launch" },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "credits the app a fact came through",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const fact = yield* seedAppMemory;

        yield* meilisearch.setSearchResponses([[indexedHit(fact.id, {})]]);

        const memories = yield* retrieve(BRUNO, [WORKSPACE_SCOPE]);

        expect(memories.map(({ id }) => id)).toStrictEqual([fact.id]);
        expect(memories[0]?.sources).toStrictEqual([
          {
            kind: "app",
            permalink: "https://tracker.example.com/tickets/42",
            label: "Ticket 42 via Tracker",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "serves what a company said and promised on a call like any other circle knowledge",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        const fact = yield* seedCircleMemory({
          kind: "knowledge",
          tag: COUNTERPART_FACT_TAG,
          text: "Northwind said price per seat is $18 per month",
        });
        const promise = yield* seedCircleMemory({
          kind: "commitment",
          tag: COUNTERPART_PROMISE_TAG,
          text: "Alex (Northwind) will send the SOC 2 report",
        });

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(fact.id, {
              scopeKind: "circle",
              scopeKey: CIRCLE_SCOPE_KEY,
              _rankingScore: 0.9,
            }),
            indexedHit(promise.id, {
              scopeKind: "circle",
              scopeKey: CIRCLE_SCOPE_KEY,
              kind: "commitment",
              _rankingScore: 0.8,
            }),
          ],
        ]);

        const memories = yield* retrieve(BRUNO, [CIRCLE_SCOPE, WORKSPACE_SCOPE]);

        expect(memories.map(({ id, tag, scope }) => ({ id, tag, scope }))).toStrictEqual([
          { id: fact.id, tag: COUNTERPART_FACT_TAG, scope: CIRCLE_SCOPE },
          { id: promise.id, tag: COUNTERPART_PROMISE_TAG, scope: CIRCLE_SCOPE },
        ]);
        expect(memories[0]?.text).toBe("Northwind said price per seat is $18 per month");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "searches the memories index once and reads the text back from Postgres",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              kind: "preference",
              _rankingScore: 0.4,
            }),
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.9 }),
          ],
        ]);

        const memories = yield* retrieve(BRUNO, [MEMBER_SCOPE, WORKSPACE_SCOPE]);

        expect(memories).toHaveLength(2);
        expect(memories.map(({ id }) => id)).toStrictEqual([
          REINTERSECT_WORKSPACE_MEMORY_ID,
          BRUNO_MEMORY_ID,
        ]);
        expect(memories[0]?.text).toBe("The workspace calls its sync engine Zero.");
        expect(memories[0]?.scope).toStrictEqual(WORKSPACE_SCOPE);
        expect(memories[1]?.kind).toBe("preference");

        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(1);
        expect(requests[0]?.indexUid).toBe(MEMORIES_INDEX_UID);
        expect(requests[0]?.limit).toBe(MEMORY_RETRIEVAL_LIMIT * MEMORY_RETRIEVAL_OVER_FETCH);
        expect(String(requests[0]?.filter)).toContain('status = "current"');
        expect(String(requests[0]?.filter)).toContain(`member:${BRUNO_MEMBER_ID}`);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attaches the conversation a fact was learned in",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* retrieve(BRUNO, [WORKSPACE_SCOPE]);

        expect(memories).toHaveLength(1);
        expect(memories[0]?.sources).toHaveLength(1);
        expect(memories[0]?.sources[0]?.kind).toBe("conversation");
        expect(memories[0]?.sources[0]?.permalink).toContain("/agents/");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a private conversation out of another member's copy of a shared fact",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const owner = yield* retrieve(BRUNO, [WORKSPACE_SCOPE]);
        const other = yield* retrieve(FABIA, [WORKSPACE_SCOPE]);

        expect(owner.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(other.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(owner[0]?.sources[0]?.label).toBe("Waiting on a connection");
        expect(other[0]?.sources).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never serves a fact the caller cannot see",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              _rankingScore: 0.9,
            }),
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.2 }),
          ],
        ]);

        const memories = yield* retrieve(FABIA, [MEMBER_SCOPE, WORKSPACE_SCOPE, CIRCLE_SCOPE]);

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a forgotten fact the index has not caught up with",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(FORGOTTEN_MEMORY_ID, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              kind: "personal",
              _rankingScore: 0.95,
            }),
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.3 }),
          ],
        ]);

        const memories = yield* retrieve(BRUNO, [MEMBER_SCOPE, WORKSPACE_SCOPE]);

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "honours the caller's limit",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.9 }),
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              _rankingScore: 0.8,
            }),
          ],
        ]);

        expect(yield* retrieve(BRUNO, [MEMBER_SCOPE, WORKSPACE_SCOPE], 1)).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives the slot a cross-scope duplicate frees to the next distinct fact",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        const twin = yield* db.agentMemory.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "member",
            scopeKey: `member:${BRUNO_MEMBER_ID}`,
            memberId: BRUNO_MEMBER_ID,
            kind: "knowledge",
            text: "The workspace calls its sync engine Zero.",
            contentHash: "b3f0d5c81e2a47b69c5d70a1382fe4b9",
            extractionVersion: "test",
          },
          select: { id: true },
        });

        yield* meilisearch.setSearchResponses([
          [
            indexedHit(twin.id, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              _rankingScore: 0.9,
            }),
            indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.8 }),
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKind: "member",
              scopeKey: `member:${BRUNO_MEMBER_ID}`,
              kind: "preference",
              _rankingScore: 0.7,
            }),
          ],
        ]);

        const memories = yield* retrieve(BRUNO, [MEMBER_SCOPE, WORKSPACE_SCOPE], 2);

        expect([...memories.map(({ id }) => id)].sort()).toStrictEqual(
          [BRUNO_MEMORY_ID, REINTERSECT_WORKSPACE_MEMORY_ID].sort(),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "runs a second entity query beside the base one and merges what both return",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* retrieveMemories({
          keywordOnly: true,
          query: "What does Zero do for the workspace?",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const requests = yield* meilisearch.getSearchRequests;
        const filters = requests.map((request) => String(request.filter));

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(requests).toHaveLength(2);
        expect(entityFiltered(filters)).toStrictEqual([
          expect.stringContaining('entities IN ["zero"]'),
        ]);
        expect(
          requests.find((request) => String(request.filter).includes("entities IN"))?.limit,
        ).toBe(MEMORY_ENTITY_QUERY_HIT_LIMIT);
        expect(requests.every(({ matchingStrategy }) => matchingStrategy === "frequency")).toBe(
          true,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "searches once when nothing in the query names a stored entity",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        yield* retrieveMemories({
          keywordOnly: true,
          query: "What does Zero do for the workspace?",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(1);
        expect(String(requests[0]?.filter)).not.toContain("entities IN");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "follows the graph through the entities index in the same round when the query names an entity",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);
        yield* meilisearch.setEntitySearchResponses([joinEntityHits]);

        const memories = yield* withJoinLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            query: "What does Zero read from?",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
              _rankingScore: 0.9,
            }),
          ],
        );
        const requests = yield* meilisearch.getSearchRequests;
        const join = joinRequest(requests);

        expect(requests).toHaveLength(3);
        expect(String(join?.filter)).toContain(`entityIds IN ${JSON.stringify(JOIN_ENTITY_IDS)}`);
        expect(String(join?.filter)).not.toContain("_foreign");
        expect(join?.hybrid).toBeUndefined();
        expect(join?.q).toBe("zero");
        expect(join?.limit).toBe(MEMORY_ENTITY_QUERY_HIT_LIMIT);
        expect(new Map(memories.map(({ id, hop }) => [id, hop]))).toStrictEqual(
          new Map([
            [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
            [BRUNO_MEMORY_ID, 1],
          ]),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the join's hits when the first hits already fill the limit with strong matches",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([
          [indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, { _rankingScore: 0.95 })],
        ]);
        yield* meilisearch.setEntitySearchResponses([joinEntityHits]);

        const memories = yield* withJoinLeg(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            limit: 1,
            query: "What does Zero read from?",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          [
            indexedHit(BRUNO_MEMORY_ID, {
              scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
              _rankingScore: 0.4,
            }),
          ],
        );

        expect(memories.map(({ id, hop }) => [id, hop])).toStrictEqual([
          [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
        ]);
        expect(joinRequest(yield* meilisearch.getSearchRequests)).toBeDefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "looks the join's entities up once, within the workspace and the turn's scopes, busiest first",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);
        yield* meilisearch.setEntitySearchResponses([joinEntityHits]);

        yield* retrieveMemories({
          hops: 1,
          keywordOnly: true,
          query: "What does Zero read from?",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        const lookups = yield* meilisearch.getEntitySearchRequests;

        expect(lookups).toHaveLength(1);
        expect(lookups[0]).toStrictEqual({
          indexUid: ENTITIES_INDEX_UID,
          q: "",
          filter: `orgId = "${REINTERSECT_ORG_ID}" AND scopeKey IN ["member:${BRUNO_MEMBER_ID}","workspace:${REINTERSECT_ORG_ID}"] AND neighbours IN ["zero"]`,
          sort: ["memoryCount:desc"],
          limit: MEMORY_JOIN_ENTITY_LIMIT,
          attributesToRetrieve: ["id"],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips the join's memories search when no entity sits next to the query's names",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* retrieveMemories({
          hops: 1,
          keywordOnly: true,
          query: "What does Zero read from?",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const requests = yield* meilisearch.getSearchRequests;

        expect(yield* meilisearch.getEntitySearchRequests).toHaveLength(1);
        expect(requests).toHaveLength(2);
        expect(joinRequest(requests)).toBeUndefined();
        expect(memories.map(({ id, hop }) => [id, hop])).toStrictEqual([
          [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the direct hits when the join's entity lookup cannot be served",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);
        yield* meilisearch.setEntitySearchResponses([joinEntityHits]);

        const memories = yield* withFailingSearches(
          retrieveMemories({
            hops: 1,
            keywordOnly: true,
            query: "What does Zero read from?",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          looksUpJoinEntities,
        );

        expect(joinRequest(yield* meilisearch.getSearchRequests)).toBeUndefined();
        expect(memories.map(({ id, hop }) => [id, hop])).toStrictEqual([
          [REINTERSECT_WORKSPACE_MEMORY_ID, 0],
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the keyword search's hits when the hybrid search comes back empty",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* withEmptyHybridLeg(
          retrieveMemories({
            keywordOnly: false,
            query: "how does the stack start",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
        );
        const requests = yield* meilisearch.getSearchRequests;

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(requests).toHaveLength(2);
        expect(requests.filter((request) => request.hybrid !== undefined)).toHaveLength(1);
        expect(requests.find((request) => request.hybrid === undefined)?.limit).toBe(
          MEMORY_KEYWORD_LEG_HIT_LIMIT,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "puts an explicit entity in the base filter and skips the candidate search",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        yield* retrieveMemories({
          entity: "Zero's",
          keywordOnly: true,
          query: "What does Zero do for the workspace?",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(1);
        expect(String(requests[0]?.filter)).toContain('entities IN ["zero"]');
        expect(requests[0]?.limit).toBe(MEMORY_RETRIEVAL_LIMIT * MEMORY_RETRIEVAL_OVER_FETCH);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "resolves a first name the caller asked for to the full name it is stored under",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Bruno St John");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        yield* retrieveMemories({
          entity: "Bruno",
          keywordOnly: true,
          query: "where is he moving",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        const requests = yield* meilisearch.getSearchRequests;

        expect(requests).toHaveLength(1);
        expect(String(requests[0]?.filter)).toContain('entities IN ["bruno st john"]');
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back to the plain query when the entity the caller asked for resolves to nothing",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* retrieveMemories({
          entity: "Nobody",
          keywordOnly: true,
          query: "what does the workspace call its sync engine",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const requests = yield* meilisearch.getSearchRequests;

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
        expect(requests).toHaveLength(1);
        expect(String(requests[0]?.filter)).not.toContain("entities IN");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the base ranking when the entity query cannot be served",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedWorkspaceEntity("Zero");
        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* withFailingSearches(
          retrieveMemories({
            keywordOnly: true,
            query: "What does Zero do for the workspace?",
            scopes: [WORKSPACE_SCOPE],
            subject: BRUNO,
          }),
          narrowsByEntity,
        );

        expect(memories.map(({ id }) => id)).toStrictEqual([REINTERSECT_WORKSPACE_MEMORY_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "serves nothing when the entity the caller asked for normalises away",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* meilisearch.setSearchResponses([[indexedHit(REINTERSECT_WORKSPACE_MEMORY_ID, {})]]);

        const memories = yield* retrieveMemories({
          entity: " '' ",
          keywordOnly: true,
          query: "What does Zero do for the workspace?",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(memories).toStrictEqual([]);
        expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks nothing when the caller holds no scopes",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        expect(yield* retrieve(BRUNO, [])).toStrictEqual([]);
        expect(yield* meilisearch.getSearchRequests).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links a fact learned in unfiled circle chat to its message in the chat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        const memory = yield* seedCircleMemory({
          kind: "knowledge",
          tag: "smalltalk",
          text: "Bruno is in Lisbon all next week.",
        });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: "retrieve-smalltalk-message",
            teamId: ALL_HANDS_TEAM_ID,
            postId: null,
            filing: "machine",
            authorId: BRUNO_MEMBER_ID,
            content: { type: "doc", content: [] },
          },
        });
        yield* db.agentMemoryProvenance.create({
          data: {
            memoryId: memory.id,
            sourceKind: "reply",
            sourceKey: "reply:retrieve-smalltalk-message",
            replyId: "retrieve-smalltalk-message",
            authorMemberId: BRUNO_MEMBER_ID,
            observedAt: new Date(Date.UTC(2026, 9, 1, 9)),
          },
        });
        yield* meilisearch.setSearchResponses([
          [indexedHit(memory.id, { scopeKind: "circle", scopeKey: CIRCLE_SCOPE_KEY })],
        ]);

        const memories = yield* retrieve(BRUNO, [CIRCLE_SCOPE]);

        expect(memories.map(({ id }) => id)).toStrictEqual([memory.id]);
        expect(memories[0]?.sources[0]?.permalink).toContain("retrieve-smalltalk-message");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
