import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  Drizzle,
  MEILISEARCH_SEARCH_RULES_VERSION,
  MeilisearchService,
  makeRedisKeyValueStoreKey,
  meilisearchTokenKey,
  RedisClientService,
} from "@reintersect/effect/services";
import { type Context, type Duration, Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { orgAndMemberCacheKey } from "#middleware/org/cache";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { makeOrgAndMemberResolver, OrgMiddlewareImpl } from "#middleware/org/implementation";
import { GetMeilisearchJWT } from "#routes/member";

vi.mock("#db", () => ({
  createRedis: () => ({}),
  drizzle: {},
  getRedisClient: () => ({}),
  prisma: {},
  redis: {},
}));

vi.mock("#services/index", async () => {
  const effect = await import("effect");

  class BetterAuthTestTag extends effect.Context.Tag("BetterAuthTestTag")<
    BetterAuthTestTag,
    unknown
  >() {}

  return { BetterAuth: BetterAuthTestTag };
});

vi.mock("#marketing/scheduling", async () => {
  const effect = await import("effect");

  return { scheduleActivation: () => effect.Effect.void };
});

const MEMBER_ID = "member_1";
const ORG_ID = "org_1";
const LEGACY_TOKEN_KEY = `reintersect::{meilisearchTokens}::${MEMBER_ID}`;
const PREVIOUS_VERSION_TOKEN_KEY = `reintersect::{meilisearchTokens}::v${MEILISEARCH_SEARCH_RULES_VERSION - 1}::${MEMBER_ID}`;

const SearchRulesPayload = Schema.parseJson(
  Schema.Struct({
    searchRules: Schema.Record({
      key: Schema.String,
      value: Schema.Struct({ filter: Schema.String }),
    }),
  }),
);

const searchRulesOf = (token: string) =>
  Schema.decodeUnknownSync(SearchRulesPayload)(
    Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
  ).searchRules;

interface RedisStub {
  readonly reads: string[];
  readonly writes: { key: string; value: string | object }[];
  readonly unlinked: string[];
  readonly store: Map<string, string>;
}

const createRedisStub = (seeded: ReadonlyArray<readonly [string, string]> = []): RedisStub => ({
  reads: [],
  writes: [],
  unlinked: [],
  store: new Map(seeded),
});

const orgLayer = Layer.succeed(CurrentOrgAndMember, {
  org: { id: ORG_ID, name: "Reintersect" },
  member: {
    id: MEMBER_ID,
    role: "member",
    userId: "user_1",
    organizationId: ORG_ID,
    createdAt: new Date(0),
  },
} as unknown as Context.Tag.Service<typeof CurrentOrgAndMember>);

interface InfraStubOptions {
  readonly active?: boolean;
}

const infraStub = (redisStub: RedisStub, { active = true }: InfraStubOptions = {}) =>
  Layer.mergeAll(
    orgLayer,
    Layer.succeed(RedisClientService, {
      get: (key: string) =>
        Effect.sync(() => {
          redisStub.reads.push(key);

          return redisStub.store.get(key) ?? null;
        }),
      set: (key: string, value: string | object, _options?: { expire?: Duration.Duration }) =>
        Effect.sync(() => {
          redisStub.writes.push({ key, value });

          return true as const;
        }),
      unlink: (keys: ReadonlyArray<string>) =>
        Effect.sync(() => {
          redisStub.unlinked.push(...keys);

          return keys.filter((key) => redisStub.store.delete(key)).length;
        }),
    } as unknown as Context.Tag.Service<typeof RedisClientService>),
    Layer.succeed(Drizzle, {
      query: {
        Member: {
          findFirst: () => Effect.succeed(active ? { id: MEMBER_ID } : undefined),
        },
        TeamMember: {
          findMany: () => ({ execute: () => Effect.succeed([{ teamId: "team_1" }]) }),
        },
      },
    } as unknown as Context.Tag.Service<typeof Drizzle>),
    Layer.succeed(MeilisearchService, {
      getKeys: () =>
        Effect.succeed({
          results: [
            {
              name: "Default Chat API Key",
              actions: ["search", "chatCompletions"],
              key: "search-key",
              uid: "00000000-0000-4000-8000-000000000000",
            },
          ],
        }),
    } as unknown as Context.Tag.Service<typeof MeilisearchService>),
  );

describe("GetMeilisearchJWT search rules versioning", () => {
  it.effect("returns a token cached under the current search rules version", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub([[meilisearchTokenKey(MEMBER_ID), "cached-token"]]);

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(token).toBe("cached-token");
      expect(redisStub.writes).toEqual([]);
    }),
  );

  it.effect("ignores a token cached under a previous search rules version", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub([[LEGACY_TOKEN_KEY, "stale-token"]]);

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(redisStub.reads).toEqual([meilisearchTokenKey(MEMBER_ID)]);
      expect(token).not.toBe("stale-token");
      expect(redisStub.writes.map(({ key }) => key)).toEqual([meilisearchTokenKey(MEMBER_ID)]);
    }),
  );

  it.effect("ignores a token cached before the imported messages rule existed", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub([[PREVIOUS_VERSION_TOKEN_KEY, "stale-token"]]);

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(meilisearchTokenKey(MEMBER_ID)).toContain(`::v${MEILISEARCH_SEARCH_RULES_VERSION}::`);
      expect(redisStub.reads).toEqual([meilisearchTokenKey(MEMBER_ID)]);
      expect(token).not.toBe("stale-token");
    }),
  );

  it.effect("scopes links to the organization and the member's readership", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(searchRulesOf(token).links).toEqual({
        filter: `orgId = "${ORG_ID}" AND (memberIds = "${MEMBER_ID}" OR circleIds IN ["team_1"])`,
      });
    }),
  );

  it.effect("scopes imported chat messages to the member's circles", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(searchRulesOf(token).importedMessages).toEqual({
        filter: `orgId = "${ORG_ID}" AND teamId IN ["team_1"]`,
      });
    }),
  );

  it.effect("scopes calls to the member's circles", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(searchRulesOf(token).calls).toEqual({
        filter: `orgId = "${ORG_ID}" AND circleIds IN ["team_1"]`,
      });
    }),
  );

  it.effect("scopes direct messages to the ones the member is part of", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(searchRulesOf(token).directMessages).toEqual({
        filter: `orgId = "${ORG_ID}" AND participantMemberIds = "${MEMBER_ID}"`,
      });
    }),
  );

  it.effect(
    "scopes app objects to workspace or circle visibility and dev installs to the developer",
    () =>
      Effect.gen(function* () {
        const redisStub = createRedisStub();

        const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

        expect(searchRulesOf(token).appObjects).toEqual({
          filter: `orgId = "${ORG_ID}" AND (installKind = "workspace" OR devMemberId = "${MEMBER_ID}") AND (visibility = "workspace" OR circleIds IN ["team_1"])`,
        });
      }),
  );

  it.effect("scopes stories to the workspace's open views and the ones the member may read", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* GetMeilisearchJWT().pipe(Effect.provide(infraStub(redisStub)));

      expect(searchRulesOf(token).stories).toEqual({
        filter: `orgId = "${ORG_ID}" AND (workspace = true OR readerMemberIds = "${MEMBER_ID}")`,
      });
    }),
  );

  it.effect("refuses a removed member that a replica's in-process cache still lets through", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub([[meilisearchTokenKey(MEMBER_ID), "cached-token"]]);

      const rejection = yield* GetMeilisearchJWT().pipe(
        Effect.flip,
        Effect.provide(infraStub(redisStub, { active: false })),
      );

      expect(rejection._tag).toBe("UnauthorizedError");
      expect(redisStub.reads).toEqual([]);
      expect(redisStub.writes).toEqual([]);
      expect(redisStub.unlinked).toContain(meilisearchTokenKey(MEMBER_ID));
      expect(redisStub.unlinked).toContain(
        makeRedisKeyValueStoreKey(orgAndMemberCacheKey(ORG_ID, "user_1")),
      );
      expect(redisStub.store.has(meilisearchTokenKey(MEMBER_ID))).toBe(false);
    }),
  );

  it("keeps the versioned key inside the shared Redis hash slot", () => {
    expect(meilisearchTokenKey(MEMBER_ID)).not.toBe(LEGACY_TOKEN_KEY);
    expect(meilisearchTokenKey(MEMBER_ID)).toContain("{meilisearchTokens}");
  });
});

const sessionAndUser = {
  session: { userId: "user_1", activeOrganizationId: ORG_ID },
  user: { id: "user_1", email: "member@example.com", firstName: "Ada", lastName: "Lovelace" },
};

const organizationDb = (deactivated: boolean) =>
  ({
    query: {
      Organization: {
        findFirst: () => ({
          prepare: () => ({
            execute: () =>
              Effect.succeed({
                id: ORG_ID,
                name: "Reintersect",
                members: [
                  {
                    id: MEMBER_ID,
                    role: "member",
                    userId: "user_1",
                    organizationId: ORG_ID,
                    subtitle: null,
                    createdAt: new Date(0),
                    deactivated,
                  },
                ],
              }),
          }),
        }),
      },
    },
  }) as unknown as Context.Tag.Service<typeof Drizzle>;

const tokenBehindOrgMiddleware = (deactivated: boolean) =>
  Effect.gen(function* () {
    const kv = yield* KeyValueStore.KeyValueStore;
    const redis = yield* RedisClientService;

    const found = yield* OrgMiddlewareImpl(
      (() => Effect.succeed(sessionAndUser)) as unknown as Parameters<typeof OrgMiddlewareImpl>[0],
      makeOrgAndMemberResolver({ db: organizationDb(deactivated), kv, redis }),
    )();

    return yield* GetMeilisearchJWT().pipe(Effect.provideService(CurrentOrgAndMember, found));
  });

describe("GetMeilisearchJWT behind the org middleware", () => {
  it.effect("is never reached for a member removed from the workspace", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub([[meilisearchTokenKey(MEMBER_ID), "cached-token"]]);

      const rejection = yield* tokenBehindOrgMiddleware(true).pipe(
        Effect.flip,
        Effect.provide(Layer.merge(infraStub(redisStub), KeyValueStore.layerMemory)),
      );

      expect(rejection._tag).toBe("UnauthorizedError");
      expect(redisStub.reads).toEqual([]);
      expect(redisStub.writes).toEqual([]);
    }),
  );

  it.effect("mints a token for an active member", () =>
    Effect.gen(function* () {
      const redisStub = createRedisStub();

      const { token } = yield* tokenBehindOrgMiddleware(false).pipe(
        Effect.provide(Layer.merge(infraStub(redisStub), KeyValueStore.layerMemory)),
      );

      expect(redisStub.reads).toEqual([meilisearchTokenKey(MEMBER_ID)]);
      expect(searchRulesOf(token).stories).toEqual({
        filter: `orgId = "${ORG_ID}" AND (workspace = true OR readerMemberIds = "${MEMBER_ID}")`,
      });
    }),
  );
});
