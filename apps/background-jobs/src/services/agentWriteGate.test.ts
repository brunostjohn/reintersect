import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer, Ref } from "effect";
import { AGENT_WRITES_PAUSED_KEY, assertAgentWritesAllowed } from "./agentWriteGate";

describe("agent write pause", () => {
  it.effect("rejects new acceptance while paused and permits it after the key is removed", () =>
    Effect.gen(function* () {
      const paused = yield* Ref.make<string | null>(null);
      const layer = Layer.succeed(RedisClientService, {
        get: (key: string) => {
          expect(key).toBe(AGENT_WRITES_PAUSED_KEY);
          return Ref.get(paused);
        },
      } as unknown as RedisClientService);

      yield* assertAgentWritesAllowed.pipe(Effect.provide(layer));
      yield* Ref.set(paused, "1");
      const error = yield* assertAgentWritesAllowed.pipe(Effect.provide(layer), Effect.flip);

      expect(error._tag).toBe("AgentWritesPaused");
      yield* Ref.set(paused, null);
      yield* assertAgentWritesAllowed.pipe(Effect.provide(layer));
    }),
  );
});
