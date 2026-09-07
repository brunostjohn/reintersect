import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Layer, Option, Ref, TestClock } from "effect";
import { CodingCacheStorage } from "./codingCacheStorage";
import {
  CODING_CACHE_MAX_COMPRESSED_BYTES,
  CODING_CACHE_PART_BYTES,
  type CodingCacheManifest,
  type CodingCacheRuntimeResult,
} from "./codingCacheTypes";
import { CodingWorkspaceCache } from "./codingWorkspaceCache";

interface RuntimeManifest extends CodingCacheManifest {
  readonly timeoutSeconds: number;
}

interface RecordedCall {
  readonly operation: string;
  readonly key: string;
  readonly uploadId?: string;
  readonly partNumber?: number;
  readonly parts?: ReadonlyArray<{ readonly PartNumber: number; readonly ETag: string }>;
}

interface FixtureOptions {
  readonly enabled?: boolean;
  readonly begin?: Effect.Effect<string>;
  readonly bytes?: number;
  readonly head?: Option.Option<{
    readonly bytes: number | undefined;
    readonly etag: string | undefined;
  }>;
  readonly runtime?: (
    manifest: RuntimeManifest,
  ) => Effect.Effect<typeof CodingCacheRuntimeResult.Type>;
  readonly output?: string;
  readonly exitCode?: number;
}

const CONFIGURATION = { name: "dependencies", paths: ["node_modules"] };
const STABLE_KEY =
  "v1/7042acede1f7b372d6cae97558ce0f01/43d4d341895979ce02c3e88e9ef29979/9f6d5c194b7e8b2dc21a4343779bf4b8/current.tar.gz";

const fixture = (options: FixtureOptions = {}) => {
  const calls: RecordedCall[] = [];
  const commands: Array<{ readonly command: string; readonly args?: ReadonlyArray<string> }> = [];
  const files: Array<{ readonly path: string; readonly content: string; readonly mode?: number }> =
    [];
  const deleted: string[] = [];
  const stopped: string[] = [];
  const manifests: RuntimeManifest[] = [];
  const result = (stdout = "") => ({
    commandId: "command",
    exitCode: options.exitCode ?? 0,
    stdout,
    stderr: "",
    output: stdout,
  });
  const record = (operation: string, key: string) =>
    Effect.sync(() => {
      calls.push({ operation, key });
    });
  const storage = CodingCacheStorage.make({
    enabled: options.enabled ?? true,
    head: (key) =>
      record("head", key).pipe(
        Effect.as(options.head ?? Option.some({ bytes: 100, etag: '"version"' })),
      ),
    downloadUrl: (key) =>
      record("downloadUrl", key).pipe(Effect.as("https://r2.example/object?secret=download")),
    uploadUrl: (key) =>
      record("uploadUrl", key).pipe(Effect.as("https://r2.example/object?secret=upload")),
    begin: (key) =>
      record("begin", key).pipe(Effect.zipRight(options.begin ?? Effect.succeed("upload-id"))),
    partUrl: (part) =>
      Effect.sync(() => {
        calls.push({ operation: "partUrl", ...part });
        return `https://r2.example/object?part=${part.partNumber}&secret=part`;
      }),
    complete: (completion) =>
      Effect.sync(() => {
        calls.push({ operation: "complete", ...completion });
      }),
    abort: (key, uploadId) =>
      Effect.sync(() => {
        calls.push({ operation: "abort", key, uploadId });
      }),
  });
  const runtime: NonNullable<FixtureOptions["runtime"]> =
    options.runtime ??
    ((manifest: RuntimeManifest) =>
      Effect.succeed({
        state: manifest.operation === "prepare" ? "prepared" : "uploaded",
        bytes: options.bytes ?? 100,
        etag: '"etag"',
      } as const));
  const sandbox = {
    runCommand: (command: (typeof commands)[number]) =>
      Effect.sync(() => {
        commands.push(command);
        return { ...result(), exitCode: 0 };
      }),
    executeCommand: (command: (typeof commands)[number]) =>
      Effect.sync(() => {
        commands.push(command);
        return result(`${"a".repeat(64)}  -`);
      }),
    writeFile: (file: (typeof files)[number]) =>
      Effect.sync(() => {
        files.push(file);
      }),
    deleteFile: ({ path }: { readonly path: string }) =>
      Effect.sync(() => {
        deleted.push(path);
      }),
    startCommand: (command: (typeof commands)[number]) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          commands.push(command);
          const file = files.find(({ path }) => path === command.args?.[1]);
          const manifest = JSON.parse(file?.content ?? "{}") as RuntimeManifest;
          manifests.push(manifest);

          return {
            id: command.args?.[1] ?? "command",
            wait: runtime(manifest).pipe(
              Effect.map((outcome) => result(options.output ?? JSON.stringify(outcome))),
            ),
          };
        }),
        (completed) =>
          Effect.sync(() => {
            stopped.push(completed.id);
          }),
      ),
  } as unknown as VercelSandboxInstance;
  const layer = CodingWorkspaceCache.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.succeed(CodingCacheStorage, storage)),
  );
  const target = {
    repositoryId: "repository-1",
    repositoryPath: "/repositories/example",
    workspaceId: "workspace-1",
    sandbox,
  };

  return { calls, commands, files, deleted, stopped, manifests, layer, target };
};

describe("direct coding cache orchestration", () => {
  it.effect("bypass performs no fingerprint, storage, or sandbox IO", () => {
    const recorded = fixture();

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      const target = { ...recorded.target, bypassCache: true };
      const configuration = { ...CONFIGURATION, key_files: ["lockfile"] };
      expect(yield* cache.restore(target, [configuration])).toEqual([
        {
          cacheName: "dependencies",
          state: "skipped",
          reason: "model_bypass",
          durationMilliseconds: 0,
        },
      ]);
      expect(yield* cache.save(target, [configuration])).toEqual([
        {
          cacheName: "dependencies",
          state: "skipped",
          reason: "model_bypass",
          durationMilliseconds: 0,
        },
      ]);
      expect(recorded.calls).toEqual([]);
      expect(recorded.commands).toEqual([]);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("preserves the stable namespace and restores with version-matched direct URL", () => {
    const recorded = fixture({ runtime: () => Effect.succeed({ state: "restored", bytes: 100 }) });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.restore(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "restored", bytes: 100 },
      ]);
      expect(recorded.calls).toEqual([
        { operation: "head", key: STABLE_KEY },
        { operation: "downloadUrl", key: STABLE_KEY },
      ]);
      expect(recorded.manifests[0]).toMatchObject({
        operation: "restore",
        expectedBytes: 100,
        headers: { "If-Match": '"version"' },
        url: "https://r2.example/object?secret=download",
      });
      expect(recorded.deleted).toHaveLength(1);
      expect(JSON.stringify(recorded.commands)).not.toContain("secret");
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("returns cold without creating runtime files for absent objects", () => {
    const recorded = fixture({ head: Option.none() });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.restore(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "cold" },
      ]);
      expect(recorded.calls.map(({ operation }) => operation)).toEqual(["head"]);
      expect(recorded.commands).toEqual([]);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("skips HEAD-declared oversized objects before signing or downloading", () => {
    const recorded = fixture({
      head: Option.some({ bytes: CODING_CACHE_MAX_COMPRESSED_BYTES + 1, etag: undefined }),
    });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.restore(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "skipped", reason: "size_limit" },
      ]);
      expect(recorded.calls.map(({ operation }) => operation)).toEqual(["head"]);
      expect(recorded.commands).toEqual([]);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("propagates preparation skips and still cleans remote temporary files", () => {
    const recorded = fixture({
      runtime: () => Effect.succeed({ state: "skipped", reason: "insufficient_disk" }),
    });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.save(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "skipped", reason: "insufficient_disk" },
      ]);
      expect(recorded.calls).toEqual([]);
      expect(recorded.deleted).toHaveLength(1);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("uploads small archives with a private manifest and metadata-only worker calls", () => {
    const recorded = fixture();

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.save(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "saved", bytes: 100 },
      ]);
      expect(recorded.calls).toEqual([{ operation: "uploadUrl", key: STABLE_KEY }]);
      expect(recorded.manifests.map(({ operation }) => operation)).toEqual(["prepare", "upload"]);
      expect(recorded.manifests[1]?.url).toBe("https://r2.example/object?secret=upload");
      expect(recorded.files.every(({ mode }) => mode === 0o600)).toBe(true);
      expect(JSON.stringify(recorded.commands)).not.toContain("secret");
      expect(recorded.deleted).toHaveLength(1);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("uploads 64 MiB parts with at most four in flight and completes in part order", () =>
    Effect.gen(function* () {
      const active = yield* Ref.make(0);
      const maximum = yield* Ref.make(0);

      const finished: number[] = [];
      const bytes = CODING_CACHE_PART_BYTES * 6 + 7;
      const recorded = fixture({
        runtime: (manifest) =>
          manifest.operation === "prepare"
            ? Effect.succeed({ state: "prepared", bytes })
            : Effect.gen(function* () {
                const current = yield* Ref.updateAndGet(active, (count) => count + 1);
                yield* Ref.update(maximum, (count) => Math.max(count, current));
                const part = Math.floor((manifest.offset ?? 0) / CODING_CACHE_PART_BYTES) + 1;
                yield* Effect.sleep(`${5 - (part % 4)} millis`);
                yield* Ref.update(active, (count) => count - 1);
                finished.push(part);
                return { state: "uploaded", etag: `"part-${part}"` } as const;
              }),
      });
      const pending = yield* Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        return yield* cache.save(recorded.target, [CONFIGURATION]);
      }).pipe(Effect.provide(recorded.layer), Effect.fork);
      yield* TestClock.adjust("1 second");

      expect(yield* Fiber.join(pending)).toMatchObject([{ state: "saved", bytes }]);
      expect(yield* Ref.get(maximum)).toBe(4);
      expect(finished).toHaveLength(7);
      expect(
        recorded.manifests
          .filter(({ operation }) => operation === "upload")
          .map(({ offset, length }) => ({ offset, length })),
      ).toEqual(
        Array.from({ length: 7 }, (_, index) => ({
          offset: index * CODING_CACHE_PART_BYTES,
          length: index === 6 ? 7 : CODING_CACHE_PART_BYTES,
        })),
      );
      expect(recorded.calls.find(({ operation }) => operation === "complete")?.parts).toEqual(
        Array.from({ length: 7 }, (_, index) => ({
          PartNumber: index + 1,
          ETag: `"part-${index + 1}"`,
        })),
      );
      expect(recorded.calls.some(({ operation }) => operation === "abort")).toBe(false);
      expect(recorded.deleted).toHaveLength(1);
    }),
  );

  it.effect("aborts multipart upload after a part fails and never completes", () => {
    const recorded = fixture({
      runtime: (manifest) =>
        Effect.succeed(
          manifest.operation === "prepare"
            ? { state: "prepared", bytes: CODING_CACHE_PART_BYTES * 3 }
            : { state: "warning" },
        ),
    });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.save(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "warning" },
      ]);
      expect(recorded.calls.filter(({ operation }) => operation === "abort")).toEqual([
        { operation: "abort", key: STABLE_KEY, uploadId: "upload-id" },
      ]);
      expect(recorded.calls.some(({ operation }) => operation === "complete")).toBe(false);
      expect(recorded.deleted).toHaveLength(1);
    }).pipe(Effect.provide(recorded.layer));
  });

  it.effect("aborts multipart work and removes temporary files on interruption", () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const recorded = fixture({
        runtime: (manifest) =>
          manifest.operation === "prepare"
            ? Effect.succeed({ state: "prepared", bytes: CODING_CACHE_PART_BYTES * 3 })
            : Deferred.succeed(started, undefined).pipe(Effect.zipRight(Effect.never)),
      });
      const pending = yield* Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        return yield* cache.save(recorded.target, [CONFIGURATION]);
      }).pipe(Effect.provide(recorded.layer), Effect.fork);
      yield* Deferred.await(started);
      yield* Fiber.interrupt(pending);

      expect(recorded.calls.filter(({ operation }) => operation === "abort")).toHaveLength(1);
      expect(recorded.calls.some(({ operation }) => operation === "complete")).toBe(false);
      expect(recorded.deleted).toHaveLength(1);
      expect(recorded.stopped.length).toBeGreaterThan(1);
    }),
  );

  it.effect("shares one aggregate five-minute budget across cache entries", () =>
    Effect.gen(function* () {
      const recorded = fixture({
        runtime: (manifest) =>
          manifest.operation === "prepare"
            ? Effect.sleep("200 seconds").pipe(
                Effect.as({ state: "prepared", bytes: 100 } as const),
              )
            : Effect.succeed({ state: "uploaded", bytes: 100 }),
      });
      const pending = yield* Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        return yield* cache.save(recorded.target, [
          CONFIGURATION,
          { ...CONFIGURATION, name: "second" },
          { ...CONFIGURATION, name: "third" },
        ]);
      }).pipe(Effect.provide(recorded.layer), Effect.fork);
      yield* TestClock.adjust("300 seconds");

      expect(yield* Fiber.join(pending)).toMatchObject([
        { state: "saved" },
        { state: "skipped", reason: "time_budget" },
        { state: "skipped", reason: "time_budget" },
      ]);
      expect(
        recorded.manifests
          .filter(({ operation }) => operation === "prepare")
          .map(({ timeoutSeconds }) => timeoutSeconds),
      ).toEqual([300, 100]);
      expect(recorded.deleted).toHaveLength(2);
    }),
  );

  it.effect("aborts multipart uploads when the shared budget expires", () =>
    Effect.gen(function* () {
      const recorded = fixture({
        runtime: (manifest) =>
          manifest.operation === "prepare"
            ? Effect.succeed({ state: "prepared", bytes: CODING_CACHE_PART_BYTES * 3 })
            : Effect.never,
      });
      const pending = yield* Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        return yield* cache.save(recorded.target, [CONFIGURATION]);
      }).pipe(Effect.provide(recorded.layer), Effect.fork);
      yield* TestClock.adjust("300 seconds");

      expect(yield* Fiber.join(pending)).toMatchObject([
        { state: "skipped", reason: "time_budget" },
      ]);
      expect(recorded.calls.filter(({ operation }) => operation === "abort")).toHaveLength(1);
      expect(recorded.deleted).toHaveLength(1);
    }),
  );

  it.effect("cleans remote files and sanitizes malformed runtime output", () => {
    const recorded = fixture({ output: "secret upload data is not JSON" });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      const results = yield* cache.save(recorded.target, [CONFIGURATION]);
      expect(results).toMatchObject([{ state: "warning" }]);
      expect(JSON.stringify(results)).not.toContain("secret");
      expect(recorded.deleted).toHaveLength(1);
      expect(recorded.calls).toEqual([]);
    }).pipe(Effect.provide(recorded.layer));
  });
  it.effect("preserves a multipart runtime time-budget skip while aborting the upload", () => {
    const recorded = fixture({
      runtime: (manifest) =>
        Effect.succeed(
          manifest.operation === "prepare"
            ? { state: "prepared", bytes: CODING_CACHE_PART_BYTES * 3 }
            : { state: "skipped", reason: "time_budget" },
        ),
    });

    return Effect.gen(function* () {
      const cache = yield* CodingWorkspaceCache;
      expect(yield* cache.save(recorded.target, [CONFIGURATION])).toMatchObject([
        { state: "skipped", reason: "time_budget" },
      ]);
      expect(recorded.calls.filter(({ operation }) => operation === "abort")).toHaveLength(1);
      expect(recorded.calls.some(({ operation }) => operation === "complete")).toBe(false);
      expect(recorded.deleted).toHaveLength(1);
    }).pipe(Effect.provide(recorded.layer));
  });
  it.effect("bounds multipart initiation that never returns while acquiring its upload", () =>
    Effect.gen(function* () {
      const recorded = fixture({ bytes: CODING_CACHE_PART_BYTES * 3, begin: Effect.never });
      const pending = yield* Effect.gen(function* () {
        const cache = yield* CodingWorkspaceCache;
        return yield* cache.save(recorded.target, [CONFIGURATION]);
      }).pipe(Effect.provide(recorded.layer), Effect.fork);
      yield* TestClock.adjust("31 seconds");

      expect(yield* Fiber.join(pending)).toMatchObject([
        { state: "skipped", reason: "time_budget" },
      ]);
      expect(recorded.calls.map(({ operation }) => operation)).toEqual(["begin"]);
      expect(recorded.deleted).toHaveLength(1);
    }),
  );
});
