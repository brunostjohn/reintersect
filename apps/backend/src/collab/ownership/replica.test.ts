import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { ReplicaIdentity } from "#collab/ownership/replica";

const identity = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.gen(function* () {
    const { replicaKey } = yield* ReplicaIdentity;

    return replicaKey;
  }).pipe(
    Effect.provide(
      ReplicaIdentity.Default.pipe(
        Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map(entries)))),
        Layer.fresh,
      ),
    ),
  );

describe("ReplicaIdentity", () => {
  it.effect("prefixes the key with the Railway replica id", () =>
    Effect.gen(function* () {
      const key = yield* identity([["RAILWAY_REPLICA_ID", "replica-7"]]);

      expect(key).toMatch(/^replica-7:[a-z0-9]+$/);
    }),
  );

  it.effect("falls back to local and stays unique per construction", () =>
    Effect.gen(function* () {
      const first = yield* identity([]);
      const second = yield* identity([]);

      expect(first).toMatch(/^local:[a-z0-9]+$/);
      expect(second).toMatch(/^local:[a-z0-9]+$/);
      expect(first).not.toBe(second);
    }),
  );
});
