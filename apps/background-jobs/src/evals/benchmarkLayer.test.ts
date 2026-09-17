import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { benchmarkMeilisearchUrl } from "#evals/benchmarkLayer";

const withMeilisearchUrl = (url: string) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["MEILISEARCH_URL", url]])));

describe("benchmarkMeilisearchUrl", () => {
  it.effect("accepts the loopback instance the worktree stack provides", () =>
    Effect.gen(function* () {
      const local = yield* benchmarkMeilisearchUrl.pipe(
        withMeilisearchUrl("http://127.0.0.1:7712"),
      );
      const named = yield* benchmarkMeilisearchUrl.pipe(
        withMeilisearchUrl("http://localhost:7712"),
      );

      expect(local.port).toBe("7712");
      expect(named.hostname).toBe("localhost");
    }),
  );

  it.effect("refuses a Meilisearch instance that is not on this machine", () =>
    Effect.gen(function* () {
      const error = yield* benchmarkMeilisearchUrl.pipe(
        withMeilisearchUrl("https://meilisearch.reintersect.com"),
        Effect.flip,
      );

      expect(error._tag).toBe("MemoryBenchMeilisearchHostError");
      expect(error).toMatchObject({ host: "meilisearch.reintersect.com" });
    }),
  );
});
