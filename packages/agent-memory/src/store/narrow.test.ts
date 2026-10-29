import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { narrowMemoryScopes } from "./narrow";

const CIRCLE_SCOPE = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
} as const;

const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const WORKSPACE_MEMORY_ID = "mem0narrowworkspacefact01";

const TWIN_MEMORY_ID = "mem0narrowworkspacetwin01";

const CIRCLE_TWIN_ID = "mem0narrowcircletwinfact1";

interface SeedMemoryOptions {
  readonly id: string;
  readonly scopeKind: "workspace" | "circle";
  readonly contentHash: string;
}

const seedMemory = Effect.fn("test.narrow.seedMemory")(function* ({
  id,
  scopeKind,
  contentHash,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind,
      scopeKey: scopeKind === "workspace" ? WORKSPACE_SCOPE_KEY : CIRCLE_SCOPE_KEY,
      teamId: scopeKind === "workspace" ? null : ALL_HANDS_TEAM_ID,
      kind: "knowledge",
      text: `Fact ${id}.`,
      contentHash,
    },
    select: { id: true },
  });
});

const seedGraph = Effect.fn("test.narrow.seedGraph")(function* (memoryId: string) {
  const db = yield* PrismaService;

  yield* db.agentMemoryEntity.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId,
      name: "Zero",
      normalizedName: "zero",
      type: "system",
    },
  });
  yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId,
      subjectNormalized: "zero",
      subjectName: "Zero",
      relation: "uses",
      objectNormalized: "postgres",
      objectName: "Postgres",
    },
  });
  yield* db.agentMemoryEntityAlias.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId,
      alias: "the sync engine",
      aliasNormalized: "the sync engine",
      canonicalName: "Zero",
      canonicalNormalized: "zero",
      source: "extraction",
    },
  });
});

const memoryRow = (memoryId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.findUniqueOrThrow({
      where: { id: memoryId },
      select: { scopeKind: true, scopeKey: true, teamId: true },
    }),
  );

const factsRevision = (scopeKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.map(
      db.agentMemoryScopeProfile.findUnique({
        where: { organizationId_scopeKey: { organizationId: REINTERSECT_ORG_ID, scopeKey } },
        select: { factsRevision: true },
      }),
      (profile) => profile?.factsRevision ?? 0,
    ),
  );

describe("narrowMemoryScopes", () => {
  it.effect(
    "moves a workspace fact into the circle with its graph and bumps both scopes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedMemory({ id: WORKSPACE_MEMORY_ID, scopeKind: "workspace", contentHash: "n1" });
        yield* seedGraph(WORKSPACE_MEMORY_ID);

        const workspaceBefore = yield* factsRevision(WORKSPACE_SCOPE_KEY);
        const circleBefore = yield* factsRevision(CIRCLE_SCOPE_KEY);

        const result = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [{ memoryId: WORKSPACE_MEMORY_ID, scopeKey: WORKSPACE_SCOPE_KEY }],
          scope: CIRCLE_SCOPE,
        });

        expect(result.narrowed).toStrictEqual([WORKSPACE_MEMORY_ID]);
        expect(result.duplicates).toStrictEqual([]);
        expect(result.touchedScopes).toStrictEqual([
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
          CIRCLE_SCOPE,
        ]);
        expect(yield* memoryRow(WORKSPACE_MEMORY_ID)).toStrictEqual({
          scopeKind: "circle",
          scopeKey: CIRCLE_SCOPE_KEY,
          teamId: ALL_HANDS_TEAM_ID,
        });
        expect(
          yield* db.agentMemoryEntity.findMany({
            where: { memoryId: WORKSPACE_MEMORY_ID },
            select: { scopeKey: true },
          }),
        ).toStrictEqual([{ scopeKey: CIRCLE_SCOPE_KEY }]);
        expect(
          yield* db.agentMemoryRelation.findMany({
            where: { memoryId: WORKSPACE_MEMORY_ID },
            select: { scopeKey: true },
          }),
        ).toStrictEqual([{ scopeKey: CIRCLE_SCOPE_KEY }]);
        expect(
          yield* db.agentMemoryEntityAlias.count({ where: { memoryId: WORKSPACE_MEMORY_ID } }),
        ).toBe(0);
        expect(yield* factsRevision(WORKSPACE_SCOPE_KEY)).toBe(workspaceBefore + 1);
        expect(yield* factsRevision(CIRCLE_SCOPE_KEY)).toBe(circleBefore + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reports a fact whose wording the circle already holds as a duplicate and leaves it",
    () =>
      Effect.gen(function* () {
        yield* seedMemory({ id: WORKSPACE_MEMORY_ID, scopeKind: "workspace", contentHash: "n2" });
        yield* seedMemory({ id: CIRCLE_TWIN_ID, scopeKind: "circle", contentHash: "n2" });

        const result = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [{ memoryId: WORKSPACE_MEMORY_ID, scopeKey: WORKSPACE_SCOPE_KEY }],
          scope: CIRCLE_SCOPE,
        });

        expect(result).toStrictEqual({
          narrowed: [],
          duplicates: [WORKSPACE_MEMORY_ID],
          touchedScopes: [],
        });
        expect((yield* memoryRow(WORKSPACE_MEMORY_ID)).scopeKind).toBe("workspace");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "moves only one of two facts with the same wording and reports the other",
    () =>
      Effect.gen(function* () {
        yield* seedMemory({ id: WORKSPACE_MEMORY_ID, scopeKind: "workspace", contentHash: "n3" });
        yield* Effect.flatMap(PrismaService, (db) =>
          db.agentMemory.create({
            data: {
              id: TWIN_MEMORY_ID,
              organizationId: REINTERSECT_ORG_ID,
              scopeKind: "repository",
              scopeKey: "repository:904812",
              repositoryId: "904812",
              repositoryFullName: "reintersect/reintersect",
              kind: "knowledge",
              text: "Fact twin.",
              contentHash: "n3",
            },
            select: { id: true },
          }),
        );

        const result = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [
            { memoryId: WORKSPACE_MEMORY_ID, scopeKey: WORKSPACE_SCOPE_KEY },
            { memoryId: TWIN_MEMORY_ID, scopeKey: "repository:904812" },
          ],
          scope: CIRCLE_SCOPE,
        });

        expect(result.narrowed).toStrictEqual([WORKSPACE_MEMORY_ID]);
        expect(result.duplicates).toStrictEqual([TWIN_MEMORY_ID]);
        expect((yield* memoryRow(TWIN_MEMORY_ID)).scopeKind).toBe("repository");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a fact whose scope moved since the caller read it, and is a no-op on a rerun",
    () =>
      Effect.gen(function* () {
        yield* seedMemory({ id: WORKSPACE_MEMORY_ID, scopeKind: "workspace", contentHash: "n4" });

        const stale = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [{ memoryId: WORKSPACE_MEMORY_ID, scopeKey: "circle:somewhere-else" }],
          scope: CIRCLE_SCOPE,
        });
        const first = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [{ memoryId: WORKSPACE_MEMORY_ID, scopeKey: WORKSPACE_SCOPE_KEY }],
          scope: CIRCLE_SCOPE,
        });
        const rerun = yield* narrowMemoryScopes({
          organizationId: REINTERSECT_ORG_ID,
          memories: [{ memoryId: WORKSPACE_MEMORY_ID, scopeKey: WORKSPACE_SCOPE_KEY }],
          scope: CIRCLE_SCOPE,
        });

        expect(stale).toStrictEqual({ narrowed: [], duplicates: [], touchedScopes: [] });
        expect(first.narrowed).toStrictEqual([WORKSPACE_MEMORY_ID]);
        expect(rerun).toStrictEqual({ narrowed: [], duplicates: [], touchedScopes: [] });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
