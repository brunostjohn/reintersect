import { fileURLToPath } from "node:url";
import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { readUnfurlFixtures } from "./fixtures";
import { replayUnfurlCorpus, replayUnfurlFixture } from "./replay";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/unfurl", import.meta.url));

const PlatformLive = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

describe("unfurl replay", () => {
  it.effect("passes every committed fixture through the production crawl mapping", () =>
    Effect.gen(function* () {
      const report = yield* replayUnfurlCorpus(FIXTURES_DIRECTORY);

      expect(report.summary.fixtures).toBeGreaterThanOrEqual(12);
      expect(Array.filter(report.results, ({ passed }) => !passed)).toEqual([]);
      expect(report.summary.assertions).toBe(report.summary.fixtures * 4);
    }).pipe(Effect.provide(PlatformLive)),
  );

  it.effect("fails a fixture whose expectation no longer matches", () =>
    Effect.gen(function* () {
      const fixtures = yield* readUnfurlFixtures(FIXTURES_DIRECTORY);
      const [fixture] = Array.filter(fixtures, ({ name }) => name === "01-og-complete");

      const result = yield* replayUnfurlFixture({
        ...fixture,
        expected: {
          ...fixture.expected,
          meta: fixture.expected.meta && { ...fixture.expected.meta, title: "A different title" },
          route: "pdf",
        },
      });

      expect(result.passed).toBe(false);
      expect(Array.map(result.mismatches, ({ field }) => field)).toEqual(["meta.title", "route"]);
    }).pipe(Effect.provide(PlatformLive)),
  );

  it.effect("blocks a redirect hop to a private address", () =>
    Effect.gen(function* () {
      const fixtures = yield* readUnfurlFixtures(FIXTURES_DIRECTORY);
      const [fixture] = Array.filter(fixtures, ({ name }) => name === "10-redirect-private-hop");

      const result = yield* replayUnfurlFixture(fixture);

      expect(result.failure).toBe("blocked");
      expect(result.passed).toBe(true);
    }).pipe(Effect.provide(PlatformLive)),
  );
});
