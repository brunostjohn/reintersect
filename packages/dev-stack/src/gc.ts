import { FileSystem } from "@effect/platform";
import { Array, Effect, Order } from "effect";
import { garbageCollectionOutput, printValue } from "#display";
import { destroyLease, staleLeases } from "#operations";
import { downOrphanProject, findOrphanComposeProjects } from "#orphans";
import { processIsAlive } from "#process";
import { listStackLeases } from "#registry";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

const deadPidPatterns = [
  /^e2e-.+-(\d+)-\d+\.lock$/u,
  /^supervisor-.+-(\d+)-\d+\.lock$/u,
  /^registry\.json\.(\d+)\.tmp$/u,
  /^registry\.lock\.stale-(\d+)-\d+$/u,
];

const watcherLogPattern = /^watcher-(.+)\.log$/u;

const entryIsLitter = (entry: string, slugs: ReadonlySet<string>) => {
  const pid = deadPidPatterns.flatMap((pattern) => pattern.exec(entry)?.[1] ?? []).at(0);
  if (pid !== undefined) {
    return processIsAlive(Number(pid)).pipe(Effect.map((alive) => !alive));
  }

  const slug = watcherLogPattern.exec(entry)?.[1];
  return Effect.succeed(slug !== undefined && !slugs.has(slug));
};

const findStateDirectoryLitter = Effect.fn("devStack.findStateDirectoryLitter")(function* (
  runtime: StackRuntime,
  leases: ReadonlyArray<StackLease>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const entries = yield* fileSystem.readDirectory(runtime.stateDirectory);
  const slugs = new Set(leases.map((lease) => lease.slug));
  const litter = yield* Effect.filter(entries, (entry) => entryIsLitter(entry, slugs));
  return Array.sort(litter, Order.string);
});

const e2eOwnerIsDead = (lease: StackLease) =>
  lease.e2eLifecycle === undefined
    ? Effect.succeed(true)
    : processIsAlive(lease.e2eLifecycle.ownerPid).pipe(Effect.map((alive) => !alive));

const reclaimableE2eProjects = Effect.fn("devStack.reclaimableE2eProjects")(function* (
  leases: ReadonlyArray<StackLease>,
  stale: ReadonlyArray<StackLease>,
) {
  const staleSlugs = new Set(stale.map((lease) => lease.slug));
  const active = leases.filter((lease) => !staleSlugs.has(lease.slug));
  const abandoned = yield* Effect.filter(active, e2eOwnerIsDead);

  return abandoned.map((lease) => lease.e2eProjectName);
});

interface GarbageCollectionOptions {
  readonly dryRun: boolean;
  readonly json: boolean;
  readonly quiet?: boolean;
}

export const runGarbageCollection = Effect.fn("devStack.runGarbageCollection")(function* (
  runtime: StackRuntime,
  options: GarbageCollectionOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const leases = yield* listStackLeases(runtime.stateDirectory);
  const stale = yield* staleLeases(leases);
  const litter = yield* findStateDirectoryLitter(runtime, leases);
  const reclaimable = yield* reclaimableE2eProjects(leases, stale);
  const orphans = yield* findOrphanComposeProjects({ leases, reclaimable, runtime });
  if (options.dryRun) {
    if (!options.quiet) {
      yield* printValue(
        garbageCollectionOutput({
          apply: false,
          failures: [],
          json: options.json,
          litter,
          orphans,
          stale,
        }),
        options.json,
      );
    }
    return;
  }

  const describeFailure = (target: string) => (error: { readonly message: string }) => ({
    message: error.message,
    target,
  });
  const [staleFailures] = yield* Effect.partition(stale, (lease) =>
    destroyLease(runtime, lease).pipe(Effect.mapError(describeFailure(lease.slug))),
  );
  const [litterFailures] = yield* Effect.partition(litter, (entry) =>
    fileSystem
      .remove(`${runtime.stateDirectory}/${entry}`, { force: true, recursive: true })
      .pipe(Effect.mapError(describeFailure(entry))),
  );
  const [orphanFailures] = yield* Effect.partition(orphans, (project) =>
    downOrphanProject(runtime, project).pipe(Effect.mapError(describeFailure(project))),
  );

  const failures = [...staleFailures, ...litterFailures, ...orphanFailures];
  if (!options.quiet) {
    yield* printValue(
      garbageCollectionOutput({
        apply: true,
        failures,
        json: options.json,
        litter,
        orphans,
        stale,
      }),
      options.json,
    );
  }
  if (failures.length > 0) {
    return yield* new StackConfigurationError({
      message: `Garbage collection failed for: ${failures
        .map((failure) => failure.target)
        .join(", ")}`,
    });
  }
});
