import type { PlatformError } from "@effect/platform/Error";
import type { MemoryModelRoute } from "#memory/types";
import { createHash, randomUUID } from "node:crypto";
import { FileSystem } from "@effect/platform";
import { EXTRACTION_PROMPT_VERSION, MemoryExtractionWireSchema } from "@reintersect/agent-memory";
import { Effect, Option, Schema } from "effect";
import { MemoryEvalUsageSchema } from "#evals/memory/runs/usage";
import { memoryExtractionModelMetadata } from "#memory/model";
import { MEMORY_SUBSCRIPTION_FALLBACK_REASONS } from "#memory/types";

const CACHE_FILE_SUFFIX = ".json";

const CACHE_PARTIAL_SUFFIX = ".partial";

const MemoryBenchFallbackReasonSchema = Schema.NullOr(
  Schema.Literal(...MEMORY_SUBSCRIPTION_FALLBACK_REASONS),
);

const MemoryBenchExtractionCallSchema = Schema.Struct({
  call: Schema.Literal("initial", "repair"),
  route: Schema.Literal("openrouter", "subscription"),
  provider: Schema.String,
  model: Schema.String,
  reasoningEffort: Schema.NullOr(Schema.String),
  durationMs: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  fallbackReason: MemoryBenchFallbackReasonSchema,
  usage: MemoryEvalUsageSchema,
});

const MemoryBenchCachedExtractionSchema = Schema.Struct({
  wire: MemoryExtractionWireSchema,
  model: Schema.String,
  provider: Schema.String,
  promptVersion: Schema.String,
  reasoningEffort: Schema.NullOr(Schema.String),
  billedTo: Schema.Literal("reintersect", "member_subscription"),
  fallbackReason: MemoryBenchFallbackReasonSchema,
  repairAttempted: Schema.Boolean,
  usage: MemoryEvalUsageSchema,
  calls: Schema.Array(MemoryBenchExtractionCallSchema),
});

export type MemoryBenchCachedExtraction = typeof MemoryBenchCachedExtractionSchema.Type;

export interface MemoryBenchExtractionCacheKey {
  readonly route: MemoryModelRoute;
  readonly text: string;
}

export interface MemoryBenchExtractionCache {
  readonly get: (
    key: MemoryBenchExtractionCacheKey,
  ) => Effect.Effect<Option.Option<MemoryBenchCachedExtraction>>;
  readonly put: (
    key: MemoryBenchExtractionCacheKey,
    value: MemoryBenchCachedExtraction,
  ) => Effect.Effect<void, PlatformError>;
}

export interface MakeMemoryBenchExtractionCacheOptions {
  readonly cacheDir: string;
}

const routeSignature = (route: MemoryModelRoute) =>
  route.kind === "openrouter"
    ? `openrouter:${route.model ?? ""}:${route.reasoningEffort ?? ""}`
    : `subscription:${route.modelProvider}:${route.model.id}:${route.reasoningEffort ?? ""}`;

export const memoryBenchCacheKeyHash = ({ route, text }: MemoryBenchExtractionCacheKey) =>
  createHash("sha256")
    .update(`${routeSignature(route)}\n${EXTRACTION_PROMPT_VERSION}\n${text}`)
    .digest("hex");

type MemoryBenchExtractionDefaults = Effect.Effect.Success<typeof memoryExtractionModelMetadata>;

const resolvedRoute = (
  route: MemoryModelRoute,
  extraction: MemoryBenchExtractionDefaults,
): MemoryModelRoute =>
  route.kind === "openrouter" && route.model === undefined
    ? {
        kind: "openrouter",
        model: extraction.model,
        reasoningEffort: route.reasoningEffort ?? extraction.reasoningEffort,
      }
    : route;

const decodeCached = Schema.decodeUnknown(Schema.parseJson(MemoryBenchCachedExtractionSchema));

const encodeCached = Schema.encode(Schema.parseJson(MemoryBenchCachedExtractionSchema));

export const makeMemoryBenchExtractionCache = Effect.fn("evals.memory.bench.extractionCache")(
  function* ({ cacheDir }: MakeMemoryBenchExtractionCacheOptions) {
    const fileSystem = yield* FileSystem.FileSystem;
    const extraction = yield* memoryExtractionModelMetadata;

    yield* fileSystem.makeDirectory(cacheDir, { recursive: true });

    const entryPath = ({ route, text }: MemoryBenchExtractionCacheKey) =>
      `${cacheDir}/${memoryBenchCacheKeyHash({ route: resolvedRoute(route, extraction), text })}${CACHE_FILE_SUFFIX}`;

    const writeAtomically = Effect.fn("evals.memory.bench.extractionCache.write")(function* (
      destination: string,
      json: string,
    ) {
      const temporary = `${destination}.${yield* Effect.sync(randomUUID)}${CACHE_PARTIAL_SUFFIX}`;

      yield* fileSystem.writeFileString(temporary, json).pipe(
        Effect.andThen(fileSystem.rename(temporary, destination)),
        Effect.onError(() => Effect.ignore(fileSystem.remove(temporary, { force: true }))),
      );
    });

    return {
      get: Effect.fn("evals.memory.bench.extractionCache.get")(
        (key: MemoryBenchExtractionCacheKey) =>
          fileSystem.readFileString(entryPath(key)).pipe(
            Effect.flatMap(decodeCached),
            Effect.map(Option.some),
            Effect.catchTags({
              BadArgument: () => Effect.succeedNone,
              ParseError: () => Effect.succeedNone,
              SystemError: () => Effect.succeedNone,
            }),
          ),
      ),
      put: Effect.fn("evals.memory.bench.extractionCache.put")(
        (key: MemoryBenchExtractionCacheKey, value: MemoryBenchCachedExtraction) =>
          encodeCached(value).pipe(
            Effect.orDie,
            Effect.flatMap((json) => writeAtomically(entryPath(key), json)),
          ),
      ),
    } satisfies MemoryBenchExtractionCache;
  },
);
