import type { WorkspaceCacheConfiguration } from "./codingWorkspaceConfiguration";
import { createId } from "@paralleldrive/cuid2";
import { Clock, Effect, Schema } from "effect";
import { CODING_CACHE_RUNTIME_PATH } from "./codingCacheRuntime";
import {
  CODING_CACHE_MAX_COMPRESSED_BYTES,
  CODING_CACHE_MAX_EXPANDED_BYTES,
  type CodingCacheManifest,
  CodingCacheRuntimeResult,
  CodingWorkspaceCacheError,
  type CodingWorkspaceCacheTarget,
} from "./codingCacheTypes";

export interface CodingCacheTransferTarget {
  readonly target: CodingWorkspaceCacheTarget;
  readonly configuration: WorkspaceCacheConfiguration;
  readonly directory: string;
  readonly deadline: number;
}

interface RunRuntimeOptions extends CodingCacheTransferTarget {
  readonly manifest: CodingCacheManifest;
}

export const runCacheRuntime = Effect.fn("codingCache.runRuntime")(function* (
  options: RunRuntimeOptions,
) {
  const now = yield* Clock.currentTimeMillis;
  const remaining = options.deadline - now;

  if (remaining <= 0) return { state: "skipped", reason: "time_budget" } as const;

  const path = `${options.directory}/${createId()}.json`;
  yield* options.target.sandbox.writeFile({
    path,
    mode: 0o600,
    content: JSON.stringify({
      ...options.manifest,
      repositoryPath: options.target.repositoryPath,
      paths: options.configuration.paths,
      archivePath: `${options.directory}/cache.tar.gz`,
      maxCompressedBytes: CODING_CACHE_MAX_COMPRESSED_BYTES,
      maxExpandedBytes: CODING_CACHE_MAX_EXPANDED_BYTES,
      timeoutSeconds: Math.max(1, Math.floor(remaining / 1000)),
    }),
  });
  const result = yield* Effect.gen(function* () {
    const command = yield* options.target.sandbox.startCommand({
      command: "python3",
      args: [CODING_CACHE_RUNTIME_PATH, path],
      timeoutMs: remaining,
    });

    return yield* command.wait;
  }).pipe(Effect.scoped);

  if (result.exitCode !== 0 || result.stdout.length > 2048) {
    return yield* new CodingWorkspaceCacheError({ message: "The cache transfer did not finish." });
  }

  return yield* Schema.decodeUnknown(Schema.parseJson(CodingCacheRuntimeResult))(result.stdout);
});
