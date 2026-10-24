import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { sweepRepositoryMemoryAvailability } from "./sweepRepositoryMemoryAvailability";

const ORGANIZATION_ID = "org-1";

const REPOSITORIES = [
  {
    repositoryId: "1",
    owner: "reintersect",
    name: "reintersect",
    fullName: "reintersect/reintersect",
    defaultBranch: "dev",
    private: true,
  },
];

const SWEEP_PAGE_SIZE = 500;

interface MemoryRow {
  readonly id: string;
  readonly repositoryAvailable: boolean;
  readonly repositoryFullName: string;
  readonly repositoryId: string;
}

interface ProfileRow {
  readonly id: string;
  readonly repositoryFullName: string;
  readonly repositoryId: string;
}

interface FindManyArgs {
  readonly distinct?: unknown;
  readonly take: number;
  readonly where: {
    readonly id?: { readonly gt: string };
    readonly organizationId?: { readonly gt: string };
  };
}

const MEMORY_ROWS: ReadonlyArray<MemoryRow> = [
  { id: "memory-1", repositoryAvailable: true, repositoryFullName: "rei/old", repositoryId: "1" },
  {
    id: "memory-2",
    repositoryAvailable: true,
    repositoryFullName: "reintersect/archived",
    repositoryId: "2",
  },
];

const PROFILE_ROWS: ReadonlyArray<ProfileRow> = [
  { id: "profile-1", repositoryFullName: "rei/old", repositoryId: "1" },
  { id: "profile-2", repositoryFullName: "reintersect/archived", repositoryId: "2" },
];

const pageOf = <Row extends { readonly id: string }>(
  rows: ReadonlyArray<Row>,
  args: FindManyArgs,
) => {
  const after = args.where.id?.gt;

  return rows.filter(({ id }) => after === undefined || id > after).slice(0, args.take);
};

const organizationPage = (args: FindManyArgs) => {
  const after = args.where.organizationId?.gt;

  return [ORGANIZATION_ID]
    .filter((organizationId) => after === undefined || organizationId > after)
    .slice(0, args.take)
    .map((organizationId) => ({ organizationId }));
};

const makePrismaLayer = (memoryRows: ReadonlyArray<MemoryRow> = MEMORY_ROWS) => {
  const agentMemoryUpdateMany = vi.fn(() => Effect.succeed({ count: 1 }));
  const agentMemoryScopeProfileUpdateMany = vi.fn(() => Effect.succeed({ count: 1 }));
  const agentMemoryFindMany = vi.fn((args: FindManyArgs) =>
    Effect.succeed(args.distinct === undefined ? pageOf(memoryRows, args) : organizationPage(args)),
  );

  return {
    agentMemoryFindMany,
    agentMemoryScopeProfileUpdateMany,
    agentMemoryUpdateMany,
    layer: Layer.succeed(PrismaService, {
      agentMemory: {
        findMany: agentMemoryFindMany,
        updateMany: agentMemoryUpdateMany,
      },
      agentMemoryScopeProfile: {
        findMany: vi.fn((args: FindManyArgs) => Effect.succeed(pageOf(PROFILE_ROWS, args))),
        updateMany: agentMemoryScopeProfileUpdateMany,
      },
    } as never),
  };
};

const makeSearchSyncLayer = () => {
  const scheduleMemoriesSync = vi.fn(() => Effect.void);
  const scheduleMemorySync = vi.fn(() => Effect.void);

  return {
    layer: Layer.succeed(SearchSyncScheduler, {
      schedulePostSync: vi.fn(() => Effect.void),
      schedulePostDecisionSync: vi.fn(() => Effect.void),
      scheduleMemoriesSync,
      scheduleMemorySync,
    } as never),
    scheduleMemoriesSync,
    scheduleMemorySync,
  };
};

const makeGithubLayer = (listRepositoriesCached: () => Effect.Effect<unknown, unknown>) =>
  Layer.mergeAll(
    Layer.succeed(GithubCoding, { listRepositoriesCached } as never),
    KeyValueStore.layerMemory,
    Layer.succeed(RedisClientService, {} as never),
  );

describe("sweepRepositoryMemoryAvailability", () => {
  it.effect("flips availability, refreshes labels and queues the search sync", () => {
    const prisma = makePrismaLayer();
    const searchSync = makeSearchSyncLayer();

    return Effect.gen(function* () {
      yield* sweepRepositoryMemoryAvailability();

      expect(prisma.agentMemoryUpdateMany).toHaveBeenCalledWith({
        data: { repositoryAvailable: false },
        where: {
          organizationId: ORGANIZATION_ID,
          repositoryAvailable: true,
          repositoryId: { in: ["2"] },
          scopeKind: "repository",
        },
      });
      expect(prisma.agentMemoryUpdateMany).toHaveBeenCalledWith({
        data: { repositoryFullName: "reintersect/reintersect" },
        where: {
          organizationId: ORGANIZATION_ID,
          repositoryId: "1",
          scopeKind: "repository",
        },
      });
      expect(prisma.agentMemoryScopeProfileUpdateMany).toHaveBeenCalledWith({
        data: { repositoryFullName: "reintersect/reintersect" },
        where: {
          organizationId: ORGANIZATION_ID,
          repositoryId: "1",
          scopeKind: "repository",
        },
      });
      expect(searchSync.scheduleMemoriesSync).toHaveBeenCalledTimes(1);
      expect(searchSync.scheduleMemoriesSync).toHaveBeenCalledWith(["memory-2", "memory-1"]);
      expect(searchSync.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prisma.layer,
          searchSync.layer,
          makeGithubLayer(() => Effect.succeed(REPOSITORIES)),
        ),
      ),
    );
  });

  it.effect("evaluates the rows that sit beyond the first page", () => {
    const archived: MemoryRow = {
      id: `memory-${String(SWEEP_PAGE_SIZE).padStart(4, "0")}`,
      repositoryAvailable: true,
      repositoryFullName: "reintersect/archived",
      repositoryId: "2",
    };
    const prisma = makePrismaLayer([
      ...Array.makeBy(
        SWEEP_PAGE_SIZE,
        (index): MemoryRow => ({
          id: `memory-${String(index).padStart(4, "0")}`,
          repositoryAvailable: true,
          repositoryFullName: "reintersect/reintersect",
          repositoryId: "1",
        }),
      ),
      archived,
    ]);
    const searchSync = makeSearchSyncLayer();

    return Effect.gen(function* () {
      yield* sweepRepositoryMemoryAvailability();

      const memoryPages = prisma.agentMemoryFindMany.mock.calls
        .map(([args]) => args)
        .filter(({ distinct }) => distinct === undefined);

      expect(memoryPages).toHaveLength(2);
      expect(memoryPages[1]?.where.id).toEqual({
        gt: `memory-${String(SWEEP_PAGE_SIZE - 1).padStart(4, "0")}`,
      });
      expect(prisma.agentMemoryUpdateMany).toHaveBeenCalledWith({
        data: { repositoryAvailable: false },
        where: {
          organizationId: ORGANIZATION_ID,
          repositoryAvailable: true,
          repositoryId: { in: ["2"] },
          scopeKind: "repository",
        },
      });
      expect(searchSync.scheduleMemoriesSync).toHaveBeenCalledTimes(1);
      expect(searchSync.scheduleMemoriesSync).toHaveBeenCalledWith([archived.id]);
      expect(searchSync.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prisma.layer,
          searchSync.layer,
          makeGithubLayer(() => Effect.succeed(REPOSITORIES)),
        ),
      ),
    );
  });

  it.effect("skips a workspace whose GitHub connection is unavailable", () => {
    const prisma = makePrismaLayer();
    const searchSync = makeSearchSyncLayer();

    return Effect.gen(function* () {
      yield* sweepRepositoryMemoryAvailability();

      expect(prisma.agentMemoryUpdateMany).not.toHaveBeenCalled();
      expect(prisma.agentMemoryScopeProfileUpdateMany).not.toHaveBeenCalled();
      expect(searchSync.scheduleMemoriesSync).not.toHaveBeenCalled();
      expect(searchSync.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prisma.layer,
          searchSync.layer,
          makeGithubLayer(() =>
            Effect.fail(
              new CodingGithubUnavailableError({
                operation: "list the repositories it can access",
                message: "GitHub couldn't list the repositories it can access.",
              }),
            ),
          ),
        ),
      ),
    );
  });
});
