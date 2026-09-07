import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Schema } from "effect";

export const CODING_CACHE_MAX_COMPRESSED_BYTES = 10 * 1024 ** 3;
export const CODING_CACHE_MAX_EXPANDED_BYTES = 20 * 1024 ** 3;
export const CODING_CACHE_BUDGET_MS = 5 * 60 * 1000;
export const CODING_CACHE_MULTIPART_THRESHOLD = 128 * 1024 ** 2;
export const CODING_CACHE_PART_BYTES = 64 * 1024 ** 2;
export const CODING_CACHE_URL_TTL_SECONDS = 15 * 60;

export const CodingCacheSkipReason = Schema.Literal(
  "model_bypass",
  "size_limit",
  "insufficient_disk",
  "time_budget",
);

export interface CodingWorkspaceCacheTarget {
  readonly repositoryId: string;
  readonly repositoryPath: string;
  readonly sandbox: VercelSandboxInstance;
  readonly workspaceId: string;
  readonly bypassCache?: boolean;
}

export interface CodingWorkspaceCacheResult {
  readonly cacheName: string;
  readonly state: "disabled" | "cold" | "restored" | "saved" | "warning" | "skipped";
  readonly warning?: string;
  readonly reason?: typeof CodingCacheSkipReason.Type;
  readonly bytes?: number;
  readonly durationMilliseconds?: number;
}

export const CodingCacheRuntimeResult = Schema.Struct({
  state: Schema.Literal("prepared", "restored", "uploaded", "skipped", "cold", "warning"),
  bytes: Schema.optional(Schema.NonNegativeInt),
  reason: Schema.optional(CodingCacheSkipReason),
  etag: Schema.optional(Schema.String.pipe(Schema.maxLength(256))),
  elapsedMs: Schema.optional(Schema.NonNegativeInt),
});

export interface CodingCacheManifest {
  readonly operation: "prepare" | "restore" | "upload";
  readonly url?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly offset?: number;
  readonly length?: number;
  readonly expectedBytes?: number;
}

export class CodingWorkspaceCacheError extends Schema.TaggedError<CodingWorkspaceCacheError>()(
  "CodingWorkspaceCacheError",
  { message: Schema.String },
) {}

export class CodingCacheSkipped extends Schema.TaggedError<CodingCacheSkipped>()(
  "CodingCacheSkipped",
  { reason: CodingCacheSkipReason },
) {}
