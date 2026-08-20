import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Composio } from "#services/composio/service";
import { readToolMetadata } from "#services/composio/toolMetadata";
import { RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisTestLayer } from "#testFixtures/redis";

const composioStub = (calls: string[], toolkit?: { slug: string }) =>
  Layer.succeed(Composio, {
    tools: {
      getRawComposioToolBySlug: (slug: string) => {
        calls.push(slug);

        return Effect.succeed({ slug, name: `${slug} tool`, toolkit });
      },
    },
  } as unknown as Composio);

const testLayer = (calls: string[], toolkit?: { slug: string }) =>
  Layer.mergeAll(
    composioStub(calls, toolkit),
    RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisTestLayer)),
  );

describe("readToolMetadata", () => {
  it.effect("resolves the toolkit from Composio on a cache miss", () =>
    Effect.gen(function* () {
      const calls: string[] = [];

      const metadata = yield* readToolMetadata("GMAIL_SEND_EMAIL").pipe(
        Effect.provide(testLayer(calls, { slug: "gmail" })),
      );

      expect(metadata).toEqual({ toolkitSlug: "gmail", toolName: "GMAIL_SEND_EMAIL tool" });
      expect(calls).toEqual(["GMAIL_SEND_EMAIL"]);
    }),
  );

  it.effect("serves a repeat read from the cache without calling Composio again", () =>
    Effect.gen(function* () {
      const calls: string[] = [];

      const metadata = yield* Effect.gen(function* () {
        yield* readToolMetadata("LINEAR_GET_ISSUE");

        return yield* readToolMetadata("LINEAR_GET_ISSUE");
      }).pipe(Effect.provide(testLayer(calls, { slug: "linear" })));

      expect(metadata).toEqual({ toolkitSlug: "linear", toolName: "LINEAR_GET_ISSUE tool" });
      expect(calls).toEqual(["LINEAR_GET_ISSUE"]);
    }),
  );

  it.effect("fails when Composio reports a tool with no toolkit", () =>
    Effect.gen(function* () {
      const calls: string[] = [];

      const error = yield* readToolMetadata("ORPHAN_TOOL").pipe(
        Effect.provide(testLayer(calls)),
        Effect.flip,
      );

      expect(error._tag).toBe("NotFoundError");
    }),
  );
});
