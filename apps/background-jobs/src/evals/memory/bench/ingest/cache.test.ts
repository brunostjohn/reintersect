import type { MemoryBenchCachedExtraction } from "#evals/memory/bench/ingest/cache";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { MemoryExtractionWireSchema } from "@reintersect/agent-memory";
import { Array, ConfigProvider, Effect, Exit, Option, Order, Schema } from "effect";
import {
  makeMemoryBenchExtractionCache,
  memoryBenchCacheKeyHash,
} from "#evals/memory/bench/ingest/cache";

const wire = Schema.decodeUnknownSync(MemoryExtractionWireSchema)({
  memories: [
    {
      text: "Caroline adopted a greyhound called Pixel.",
      kind: "personal",
      scope: { kind: "member", memberHandle: "m1" },
      aboutMember: "m1",
      validUntil: null,
      dueOn: null,
      tag: null,
      operation: "add",
      supersedes: null,
      sources: [{ messageHandle: "s1", quote: null }],
      salience: "detail",
      entities: [],
      relations: [],
    },
  ],
  clarifications: [],
});

const cachedExtraction: MemoryBenchCachedExtraction = {
  wire,
  model: "test-model",
  provider: "OpenRouter",
  promptVersion: "test-prompt",
  reasoningEffort: "low",
  billedTo: "reintersect",
  fallbackReason: null,
  repairAttempted: false,
  usage: {
    calls: 1,
    costUsd: 0.01,
    inputTokens: 100,
    outputTokens: 20,
    totalTokens: 120,
    reasoningTokens: null,
    cachedInputTokens: null,
  },
  calls: [
    {
      call: "initial",
      route: "openrouter",
      provider: "OpenRouter",
      model: "test-model",
      reasoningEffort: "low",
      durationMs: 12,
      costUsd: 0.01,
      fallbackReason: null,
      usage: {
        calls: 1,
        costUsd: 0.01,
        inputTokens: 100,
        outputTokens: 20,
        totalTokens: 120,
        reasoningTokens: null,
        cachedInputTokens: null,
      },
    },
  ],
};

const key = {
  route: { kind: "openrouter" as const, model: "test-model" },
  text: "m1: I adopted a greyhound called Pixel.",
};

const defaultRouteKey = { route: { kind: "openrouter" as const }, text: key.text };

const withExtractionModel = (model: string) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map([["AI_MEMORY_EXTRACTION_MODEL", model]])),
  );

const WRITER_COUNT = 8;

const READER_COUNT = 16;

const directoryEntries = Effect.fn("test.benchCacheEntries")(function* (cacheDir: string) {
  const fileSystem = yield* FileSystem.FileSystem;

  return Array.sort(yield* fileSystem.readDirectory(cacheDir), Order.string);
});

const withCacheDir = <A, E>(
  use: (cacheDir: string) => Effect.Effect<A, E, FileSystem.FileSystem>,
) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const cacheDir = yield* fileSystem.makeTempDirectoryScoped();

    return yield* use(`${cacheDir}/extractions`);
  }).pipe(Effect.scoped, Effect.provide(BunContext.layer));

describe("makeMemoryBenchExtractionCache", () => {
  it.effect("misses before a write and returns the stored extraction after one", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const cache = yield* makeMemoryBenchExtractionCache({ cacheDir });

        expect(yield* cache.get(key)).toStrictEqual(Option.none());

        yield* cache.put(key, cachedExtraction);
        const hit = yield* cache.get(key);

        expect(Option.getOrNull(hit)).toStrictEqual(cachedExtraction);
      }),
    ),
  );

  it.effect("keys the entry on the route and the window text", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const cache = yield* makeMemoryBenchExtractionCache({ cacheDir });

        yield* cache.put(key, cachedExtraction);

        expect(yield* cache.get({ ...key, text: "m1: something else" })).toStrictEqual(
          Option.none(),
        );
        expect(
          yield* cache.get({ ...key, route: { kind: "openrouter", model: "other-model" } }),
        ).toStrictEqual(Option.none());
      }),
    ),
  );

  it.effect("never reads a half-written entry while writers are running", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const cache = yield* makeMemoryBenchExtractionCache({ cacheDir });
        const writes = Array.makeBy(WRITER_COUNT, (index) =>
          cache.put(key, {
            ...cachedExtraction,
            model: `test-model-${index}`,
          }),
        );
        const reads = Array.makeBy(READER_COUNT, () => cache.get(key));
        const [written, read] = yield* Effect.all(
          [
            Effect.all(writes, { concurrency: "unbounded" }),
            Effect.all(reads, { concurrency: "unbounded" }),
          ],
          { concurrency: "unbounded" },
        );

        expect(written).toHaveLength(WRITER_COUNT);
        expect(
          Array.every(read, (entry) =>
            Option.match(entry, {
              onNone: () => true,
              onSome: (value) => value.model.startsWith("test-model-"),
            }),
          ),
        ).toBe(true);

        const settled = yield* cache.get(key);

        expect(Option.isSome(settled)).toBe(true);
        expect(yield* directoryEntries(cacheDir)).toStrictEqual([
          `${memoryBenchCacheKeyHash(key)}.json`,
        ]);
      }),
    ),
  );

  it.effect("removes the temporary entry when the write cannot be renamed into place", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const cache = yield* makeMemoryBenchExtractionCache({ cacheDir });
        const occupied = `${cacheDir}/${memoryBenchCacheKeyHash(key)}.json`;

        yield* fileSystem.makeDirectory(occupied, { recursive: true });
        yield* fileSystem.writeFileString(`${occupied}/blocker`, "blocked");

        const exit = yield* Effect.exit(cache.put(key, cachedExtraction));

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* directoryEntries(cacheDir)).toStrictEqual([
          `${memoryBenchCacheKeyHash(key)}.json`,
        ]);
      }),
    ),
  );

  it.effect("never replays what another extraction model wrote on the default route", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const terra = yield* makeMemoryBenchExtractionCache({ cacheDir }).pipe(
          withExtractionModel("openai/gpt-5.6-terra"),
        );
        const luna = yield* makeMemoryBenchExtractionCache({ cacheDir }).pipe(
          withExtractionModel("openai/gpt-5.6-luna"),
        );

        yield* terra.put(defaultRouteKey, cachedExtraction);

        expect(yield* luna.get(defaultRouteKey)).toStrictEqual(Option.none());
        expect(Option.isSome(yield* terra.get(defaultRouteKey))).toBe(true);
      }),
    ),
  );

  it.effect("leaves the entry an explicit route already wrote where it is", () =>
    withCacheDir((cacheDir) =>
      Effect.gen(function* () {
        const cache = yield* makeMemoryBenchExtractionCache({ cacheDir }).pipe(
          withExtractionModel("openai/gpt-5.6-terra"),
        );

        yield* cache.put(key, cachedExtraction);

        expect(yield* directoryEntries(cacheDir)).toStrictEqual([
          `${memoryBenchCacheKeyHash(key)}.json`,
        ]);
        expect(Option.isSome(yield* cache.get(key))).toBe(true);
      }),
    ),
  );

  it("hashes the same key to the same digest", () => {
    expect(memoryBenchCacheKeyHash(key)).toBe(memoryBenchCacheKeyHash({ ...key }));
    expect(memoryBenchCacheKeyHash(key)).not.toBe(
      memoryBenchCacheKeyHash({ ...key, text: `${key.text} ` }),
    );
  });
});
