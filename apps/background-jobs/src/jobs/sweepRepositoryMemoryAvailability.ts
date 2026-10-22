import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { SweepRepositoryMemoryAvailabilityDefinition } from "#jobDefinitions/sweepRepositoryMemoryAvailability";
import { implementJob } from "#lib/jobs/index";
import { scanKeyset } from "#lib/jobs/keysetScan";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { planRepositoryAvailability, planRepositoryRenames } from "./repositoryAvailability";

const SWEEP_PAGE_SIZE = 500;
const REPOSITORY_SCOPE = { scopeKind: "repository" } as const;

const sweepOrganization = Effect.fn("jobs.sweepRepositoryMemoryAvailability.organization")(
  function* (organizationId: string) {
    const db = yield* PrismaService;
    const github = yield* GithubCoding;
    const searchSync = yield* SearchSyncScheduler;

    const repositories = yield* github.listRepositoriesCached(organizationId);
    const memories = yield* scanKeyset({
      cursorOf: ({ id }) => id,
      pageSize: SWEEP_PAGE_SIZE,
      loadPage: (after: string | null) =>
        db.agentMemory.findMany({
          orderBy: { id: "asc" },
          select: {
            id: true,
            repositoryAvailable: true,
            repositoryFullName: true,
            repositoryId: true,
          },
          take: SWEEP_PAGE_SIZE,
          where: {
            organizationId,
            ...REPOSITORY_SCOPE,
            ...(after === null ? {} : { id: { gt: after } }),
          },
        }),
    });
    const availability = planRepositoryAvailability({ repositories, rows: memories.rows });
    const memoryRenames = planRepositoryRenames({ repositories, rows: memories.rows });

    yield* db.agentMemory
      .updateMany({
        data: { repositoryAvailable: true },
        where: {
          organizationId,
          repositoryAvailable: false,
          repositoryId: { in: Array.fromIterable(availability.availableRepositoryIds) },
          ...REPOSITORY_SCOPE,
        },
      })
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(availability.availableRepositoryIds)));
    yield* db.agentMemory
      .updateMany({
        data: { repositoryAvailable: false },
        where: {
          organizationId,
          repositoryAvailable: true,
          repositoryId: { in: Array.fromIterable(availability.unavailableRepositoryIds) },
          ...REPOSITORY_SCOPE,
        },
      })
      .pipe(
        Effect.when(() => Array.isNonEmptyReadonlyArray(availability.unavailableRepositoryIds)),
      );
    yield* Effect.forEach(
      memoryRenames.renames,
      ({ repositoryFullName, repositoryId }) =>
        db.agentMemory.updateMany({
          data: { repositoryFullName },
          where: { organizationId, repositoryId, ...REPOSITORY_SCOPE },
        }),
      { discard: true },
    );

    const profiles = yield* scanKeyset({
      cursorOf: ({ id }) => id,
      pageSize: SWEEP_PAGE_SIZE,
      loadPage: (after: string | null) =>
        db.agentMemoryScopeProfile.findMany({
          orderBy: { id: "asc" },
          select: { id: true, repositoryFullName: true, repositoryId: true },
          take: SWEEP_PAGE_SIZE,
          where: {
            organizationId,
            ...REPOSITORY_SCOPE,
            ...(after === null ? {} : { id: { gt: after } }),
          },
        }),
    });
    const profileRenames = planRepositoryRenames({ repositories, rows: profiles.rows });

    yield* Effect.logWarning("The repository memory sweep read more than one page", {
      memories: memories.rows.length,
      organizationId,
      pages: memories.pages + profiles.pages,
      profiles: profiles.rows.length,
    }).pipe(Effect.when(() => memories.pages > 1 || profiles.pages > 1));
    yield* Effect.forEach(
      profileRenames.renames,
      ({ repositoryFullName, repositoryId }) =>
        db.agentMemoryScopeProfile.updateMany({
          data: { repositoryFullName },
          where: { organizationId, repositoryId, ...REPOSITORY_SCOPE },
        }),
      { discard: true },
    );
    yield* Effect.forEach(
      Array.dedupe(Array.appendAll(availability.changedRowIds, memoryRenames.changedRowIds)),
      (memoryId) => searchSync.scheduleMemorySync(memoryId),
      { discard: true },
    );
  },
  (effect, organizationId) =>
    effect.pipe(
      Effect.catchTag("CodingGithubUnavailableError", (error) =>
        Effect.logWarning("Skipped a workspace during the repository memory sweep", {
          message: error.message,
          operation: error.operation,
          organizationId,
        }),
      ),
    ),
);

export const sweepRepositoryMemoryAvailability = Effect.fn(
  "SweepRepositoryMemoryAvailabilityJob.run",
)(function* () {
  const db = yield* PrismaService;

  const organizations = yield* scanKeyset({
    cursorOf: ({ organizationId }) => organizationId,
    pageSize: SWEEP_PAGE_SIZE,
    loadPage: (after: string | null) =>
      db.agentMemory.findMany({
        distinct: ["organizationId"],
        orderBy: { organizationId: "asc" },
        select: { organizationId: true },
        take: SWEEP_PAGE_SIZE,
        where: {
          ...REPOSITORY_SCOPE,
          ...(after === null ? {} : { organizationId: { gt: after } }),
        },
      }),
  });

  yield* Effect.logWarning("The repository memory sweep read more than one workspace page", {
    organizations: organizations.rows.length,
    pages: organizations.pages,
  }).pipe(Effect.when(() => organizations.pages > 1));
  yield* Effect.forEach(
    organizations.rows,
    ({ organizationId }) => sweepOrganization(organizationId),
    { discard: true },
  );
});

export const SweepRepositoryMemoryAvailability = implementJob(
  SweepRepositoryMemoryAvailabilityDefinition,
  { run: sweepRepositoryMemoryAvailability },
);
