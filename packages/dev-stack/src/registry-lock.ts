import { FileSystem } from "@effect/platform";
import { Clock, Duration, Effect, Option, Schedule } from "effect";
import { processIsAlive } from "#process";
import { StackRegistryError } from "#types";

const REGISTRY_LOCK_NAME = "registry.lock";
const REGISTRY_LOCK_STALE_MILLIS = 60_000;
const registrySemaphore = Effect.runSync(Effect.makeSemaphore(1));

const lockPath = (stateDirectory: string) => `${stateDirectory}/${REGISTRY_LOCK_NAME}`;
const registryFailure = (message: string) => new StackRegistryError({ message });

interface ObservedLock {
  readonly birthtime: number | undefined;
  readonly dev: number;
  readonly inode: number | undefined;
}

interface RecoverWinnerOptions {
  readonly observed: ObservedLock;
  readonly path: string;
  readonly winnerPath: string;
}

const recoverExistingWinner = Effect.fn("devStack.recoverExistingRegistryWinner")(function* ({
  observed,
  path,
  winnerPath,
}: RecoverWinnerOptions) {
  const fileSystem = yield* FileSystem.FileSystem;

  const winnerExists = yield* fileSystem.exists(winnerPath);
  if (!winnerExists) return;

  const entries = yield* fileSystem.readDirectory(winnerPath);
  const ownerPid = entries
    .map((entry) => /^owner-(\d+)$/u.exec(entry)?.[1])
    .find((value) => value !== undefined);
  const ownerAlive = ownerPid ? yield* processIsAlive(Number(ownerPid)) : false;
  if (ownerAlive) {
    return yield* registryFailure("Stack registry lock recovery is already active");
  }

  const identity = observed.inode ?? observed.birthtime ?? "unknown";
  yield* fileSystem.rename(
    winnerPath,
    `${path}/recovery-dead-${ownerPid ?? "unknown"}-${identity}`,
  );
});

const recoverStaleLock = Effect.fn("devStack.recoverStaleRegistryLock")(function* (
  path: string,
  observed: ObservedLock,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const candidatePath = `${path}/recovery-${process.pid}`;
  const winnerPath = `${path}/recovery-winner`;
  yield* fileSystem.remove(candidatePath, { force: true, recursive: true });
  yield* fileSystem.makeDirectory(candidatePath);
  yield* fileSystem.makeDirectory(`${candidatePath}/owner-${process.pid}`);

  yield* recoverExistingWinner({ observed, path, winnerPath });
  yield* fileSystem.rename(candidatePath, winnerPath);
  const currentInfo = yield* fileSystem.stat(path);
  const currentInode = Option.getOrUndefined(currentInfo.ino);
  const currentBirthtime = Option.getOrUndefined(currentInfo.birthtime)?.getTime();
  const sameLock =
    observed.dev === currentInfo.dev &&
    (observed.inode !== undefined
      ? observed.inode === currentInode
      : observed.birthtime !== undefined && observed.birthtime === currentBirthtime);
  if (!sameLock) {
    yield* fileSystem.remove(winnerPath, { force: true, recursive: true });
    return yield* registryFailure("Stack registry lock changed during stale recovery");
  }

  const now = yield* Clock.currentTimeMillis;
  const tombstonePath = `${path}.stale-${process.pid}-${now}`;
  yield* fileSystem.rename(path, tombstonePath);
  yield* fileSystem
    .makeDirectory(path)
    .pipe(
      Effect.ensuring(
        fileSystem.remove(tombstonePath, { force: true, recursive: true }).pipe(Effect.orDie),
      ),
    );
});

const acquireRegistryLock = Effect.fn("devStack.acquireRegistryLock")(
  function* (stateDirectory: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const now = yield* Clock.currentTimeMillis;

    const path = lockPath(stateDirectory);
    yield* fileSystem.makeDirectory(stateDirectory, { recursive: true });

    const exists = yield* fileSystem.exists(path);
    if (exists) {
      const info = yield* fileSystem.stat(path);
      const modifiedAt = Option.map(info.mtime, (date) => date.getTime()).pipe(
        Option.getOrElse(() => now),
      );
      if (now - modifiedAt > REGISTRY_LOCK_STALE_MILLIS) {
        yield* recoverStaleLock(path, {
          birthtime: Option.getOrUndefined(info.birthtime)?.getTime(),
          dev: info.dev,
          inode: Option.getOrUndefined(info.ino),
        });
        return;
      }
    }

    yield* fileSystem.makeDirectory(path);
  },
  Effect.retry(Schedule.addDelay(Schedule.recurs(100), () => Duration.millis(50))),
  Effect.mapError((error) =>
    registryFailure(`Could not acquire stack registry lock: ${error.message}`),
  ),
);

export const withRegistryLock = <A, E, R>(
  stateDirectory: string,
  use: Effect.Effect<A, E, R>,
): Effect.Effect<A, E | StackRegistryError, R | FileSystem.FileSystem> =>
  registrySemaphore.withPermits(1)(
    Effect.acquireUseRelease(
      acquireRegistryLock(stateDirectory),
      () => use,
      () =>
        FileSystem.FileSystem.pipe(
          Effect.flatMap((fileSystem) =>
            fileSystem.remove(lockPath(stateDirectory), { force: true, recursive: true }),
          ),
          Effect.orDie,
        ),
    ),
  );
