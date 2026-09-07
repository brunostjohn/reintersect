import type { WorkspaceCacheConfiguration } from "./codingWorkspaceConfiguration";
import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { Array, Clock, Effect, Option, Ref } from "effect";
import { CODING_CACHE_RUNTIME_SOURCE } from "./codingCacheRuntime";
import { CodingCacheStorage } from "./codingCacheStorage";
import { type CodingCacheTransferTarget, runCacheRuntime } from "./codingCacheTransfer";
import {
  CODING_CACHE_BUDGET_MS,
  CODING_CACHE_MAX_COMPRESSED_BYTES,
  CODING_CACHE_MULTIPART_THRESHOLD,
  CODING_CACHE_PART_BYTES,
  CodingCacheSkipped,
  CodingWorkspaceCacheError,
  type CodingWorkspaceCacheResult,
  type CodingWorkspaceCacheTarget,
} from "./codingCacheTypes";
import { shellQuote } from "./codingWorkspaceHelpers";

export type { CodingWorkspaceCacheResult, CodingWorkspaceCacheTarget } from "./codingCacheTypes";

export const CODING_CACHE_NAMESPACE_VERSION = "v1";

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);

interface CacheObjectOptions {
  readonly target: CodingWorkspaceCacheTarget;
  readonly configuration: WorkspaceCacheConfiguration;
}

const cacheObjectKey = Effect.fn("codingCache.objectKey")(function* ({
  target,
  configuration,
}: CacheObjectOptions) {
  const fingerprint = yield* configuration.key_files === undefined ||
  configuration.key_files.length === 0
    ? Effect.succeed("current")
    : target.sandbox
        .executeCommand({
          cwd: target.repositoryPath,
          command: `set -o pipefail; sha256sum -- ${configuration.key_files.map(shellQuote).join(" ")} | sha256sum`,
        })
        .pipe(
          Effect.flatMap((result) =>
            result.exitCode === 0 && /^[a-f0-9]{64}\s/.test(result.stdout)
              ? Effect.succeed(result.stdout.trim().split(/\s+/)[0])
              : Effect.fail(
                  new CodingWorkspaceCacheError({ message: "Cache fingerprint failed." }),
                ),
          ),
        );

  return `${CODING_CACHE_NAMESPACE_VERSION}/${digest(target.workspaceId)}/${digest(target.repositoryId)}/${digest(
    {
      name: configuration.name,
      paths: configuration.paths,
      keyFiles: configuration.key_files ?? [],
    },
  )}/${fingerprint}.tar.gz`;
});

interface UploadCacheOptions extends CodingCacheTransferTarget {
  readonly key: string;
  readonly bytes: number;
}

export class CodingWorkspaceCache extends Effect.Service<CodingWorkspaceCache>()(
  "@reintersect/background-jobs/CodingWorkspaceCache",
  {
    dependencies: [CodingCacheStorage.Default],
    effect: Effect.gen(function* () {
      const storage = yield* CodingCacheStorage;

      const uploadCacheArchive = Effect.fn("codingCache.uploadArchive")(function* (
        options: UploadCacheOptions,
      ) {
        if (options.bytes < CODING_CACHE_MULTIPART_THRESHOLD) {
          const url = yield* storage.uploadUrl(options.key);

          return yield* runCacheRuntime({ ...options, manifest: { operation: "upload", url } });
        }

        return yield* Effect.gen(function* () {
          const completed = yield* Ref.make(false);

          const uploadId = yield* Effect.acquireRelease(
            storage.begin(options.key).pipe(
              Effect.interruptible,
              Effect.timeoutFail({
                duration: "30 seconds",
                onTimeout: () => new CodingCacheSkipped({ reason: "time_budget" }),
              }),
            ),
            (id) =>
              Ref.get(completed).pipe(
                Effect.flatMap((done) => (done ? Effect.void : storage.abort(options.key, id))),
                Effect.timeout("10 seconds"),
                Effect.catchAll(() => Effect.logWarning("Coding cache multipart cleanup failed")),
              ),
          );
          const parts = yield* Effect.forEach(
            Array.range(1, Math.ceil(options.bytes / CODING_CACHE_PART_BYTES)),
            (partNumber) =>
              Effect.gen(function* () {
                const url = yield* storage.partUrl({ key: options.key, uploadId, partNumber });
                const offset = (partNumber - 1) * CODING_CACHE_PART_BYTES;
                const result = yield* runCacheRuntime({
                  ...options,
                  manifest: {
                    operation: "upload",
                    url,
                    offset,
                    length: Math.min(CODING_CACHE_PART_BYTES, options.bytes - offset),
                  },
                });

                if (result.state === "skipped" && result.reason !== undefined) {
                  return yield* new CodingCacheSkipped({ reason: result.reason });
                }

                if (
                  result.state !== "uploaded" ||
                  !("etag" in result) ||
                  result.etag === undefined
                ) {
                  return yield* new CodingWorkspaceCacheError({
                    message: "A cache upload part did not finish.",
                  });
                }

                return { PartNumber: partNumber, ETag: result.etag };
              }),
            { concurrency: 4 },
          );
          yield* storage.complete({ key: options.key, uploadId, parts });
          yield* Ref.set(completed, true);

          return { state: "uploaded", bytes: options.bytes } as const;
        }).pipe(Effect.scoped);
      });

      const transfer = Effect.fn("codingWorkspaceCache.transfer")(function* (options: {
        readonly target: CodingWorkspaceCacheTarget;
        readonly configurations: ReadonlyArray<WorkspaceCacheConfiguration>;
        readonly operation: "restore" | "save";
      }) {
        const { target, configurations, operation } = options;
        const startedAt = yield* Clock.currentTimeMillis;
        const deadline = startedAt + CODING_CACHE_BUDGET_MS;

        return yield* Effect.forEach(configurations, (configuration) =>
          Effect.gen(function* () {
            const started = yield* Clock.currentTimeMillis;
            const base = { cacheName: configuration.name, durationMilliseconds: 0 };

            if (target.bypassCache)
              return {
                ...base,
                state: "skipped",
                reason: "model_bypass",
              } satisfies CodingWorkspaceCacheResult;
            if (!storage.enabled)
              return {
                ...base,
                state: "disabled",
                warning: "The build cache isn't configured, so setup ran without it.",
              } satisfies CodingWorkspaceCacheResult;
            if (started >= deadline)
              return {
                ...base,
                state: "skipped",
                reason: "time_budget",
              } satisfies CodingWorkspaceCacheResult;

            const outcome = yield* Effect.gen(function* () {
              const key = yield* cacheObjectKey({ target, configuration });
              const object = yield* operation === "restore"
                ? storage.head(key)
                : Effect.succeed(Option.none());

              if (operation === "restore" && Option.isNone(object))
                return { state: "cold" } as const;
              if (
                Option.isSome(object) &&
                (object.value.bytes ?? 0) > CODING_CACHE_MAX_COMPRESSED_BYTES
              ) {
                return {
                  state: "skipped",
                  reason: "size_limit",
                  bytes: object.value.bytes,
                } as const;
              }

              const directory = `/tmp/reintersect-cache-${createId()}`;
              yield* Effect.acquireRelease(
                target.sandbox
                  .runCommand({ command: "mkdir", args: ["-m", "700", "--", directory] })
                  .pipe(
                    Effect.flatMap((result) =>
                      result.exitCode === 0
                        ? Effect.void
                        : Effect.fail(
                            new CodingWorkspaceCacheError({
                              message: "Cache temporary directory unavailable.",
                            }),
                          ),
                    ),
                  ),
                () =>
                  target.sandbox.deleteFile({ path: directory, recursive: true }).pipe(
                    Effect.timeout("10 seconds"),
                    Effect.catchAll(() =>
                      Effect.logWarning("Coding cache temporary directory cleanup failed"),
                    ),
                  ),
              );
              yield* target.sandbox.writeFile({
                path: `${directory}/runtime.py`,
                content: CODING_CACHE_RUNTIME_SOURCE,
                mode: 0o600,
              });
              const context = { target, configuration, directory, deadline };

              if (operation === "restore") {
                const url = yield* storage.downloadUrl(key);
                const metadata = Option.getOrUndefined(object);

                return yield* runCacheRuntime({
                  ...context,
                  manifest: {
                    operation: "restore",
                    url,
                    expectedBytes: metadata?.bytes,
                    headers:
                      metadata?.etag === undefined ? undefined : { "If-Match": metadata.etag },
                  },
                });
              }

              const prepared = yield* runCacheRuntime({
                ...context,
                manifest: { operation: "prepare" },
              });

              if (prepared.state !== "prepared") return prepared;
              if (!("bytes" in prepared) || prepared.bytes === undefined)
                return yield* new CodingWorkspaceCacheError({
                  message: "Cache archive size unavailable.",
                });

              return yield* uploadCacheArchive({ ...context, key, bytes: prepared.bytes });
            }).pipe(
              Effect.scoped,
              Effect.timeoutOption(Math.max(1, deadline - started)),
              Effect.map(
                Option.getOrElse(() => ({ state: "skipped", reason: "time_budget" }) as const),
              ),
              Effect.catchTag("CodingCacheSkipped", ({ reason }) =>
                Effect.succeed({ state: "skipped", reason } as const),
              ),
              Effect.orElseSucceed(() => ({ state: "warning" }) as const),
            );
            const finished = yield* Clock.currentTimeMillis;
            const state = outcome.state === "uploaded" ? "saved" : outcome.state;
            const result: CodingWorkspaceCacheResult = {
              ...base,
              state: state === "prepared" ? "warning" : state,
              bytes: "bytes" in outcome ? outcome.bytes : undefined,
              reason: "reason" in outcome ? outcome.reason : undefined,
              durationMilliseconds: finished - started,
              warning:
                state === "warning"
                  ? `The build cache couldn't be ${operation === "save" ? "saved" : "restored"}.`
                  : undefined,
            };
            yield* Effect.annotateCurrentSpan({
              cacheOperation: operation,
              cacheState: result.state,
              cacheBytes: result.bytes ?? 0,
              cacheDurationMs: result.durationMilliseconds ?? 0,
            });

            return result;
          }).pipe(
            Effect.tap((result) =>
              Effect.logInfo("Coding cache transfer outcome", {
                operation,
                state: result.state,
                reason: "reason" in result ? result.reason : undefined,
                bytes: "bytes" in result ? result.bytes : undefined,
                durationMilliseconds:
                  "durationMilliseconds" in result ? result.durationMilliseconds : 0,
              }),
            ),
            Effect.withSpan("codingWorkspaceCache.entry"),
          ),
        );
      });

      return {
        restore: (
          target: CodingWorkspaceCacheTarget,
          configurations: ReadonlyArray<WorkspaceCacheConfiguration>,
        ) => transfer({ target, configurations, operation: "restore" }),
        save: (
          target: CodingWorkspaceCacheTarget,
          configurations: ReadonlyArray<WorkspaceCacheConfiguration>,
        ) => transfer({ target, configurations, operation: "save" }),
      };
    }),
  },
) {}
