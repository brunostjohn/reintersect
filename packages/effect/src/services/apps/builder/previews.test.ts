import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Layer } from "effect";
import { RedisClientService } from "#services/redis";
import { AGENT_PREVIEW_MEMORY } from "./constants";
import { deployedInConversation, rememberAgentPreview } from "./previews";

const memoryRedis = () => {
  const store = new Map<string, { value: string; expire?: Duration.Duration }>();
  const layer = Layer.succeed(RedisClientService, {
    has: (key: string) => Effect.sync(() => store.has(key)),
    set: (key: string, value: string, options?: { readonly expire?: Duration.Duration }) =>
      Effect.sync(() => {
        store.set(key, { value, expire: options?.expire });

        return true as const;
      }),
  } as never);

  return { store, layer };
};

describe("agent preview deploys", () => {
  it.effect("answers true only for the conversation that deployed the version", () => {
    const redis = memoryRedis();

    return Effect.gen(function* () {
      yield* rememberAgentPreview({ conversationId: "conversation-1", versionId: "version-1" });

      expect(
        yield* deployedInConversation({ conversationId: "conversation-1", versionId: "version-1" }),
      ).toBe(true);
      expect(
        yield* deployedInConversation({ conversationId: "conversation-2", versionId: "version-1" }),
      ).toBe(false);
      expect(
        yield* deployedInConversation({ conversationId: "conversation-1", versionId: "version-2" }),
      ).toBe(false);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("remembers a deploy for a bounded time", () => {
    const redis = memoryRedis();

    return Effect.gen(function* () {
      yield* rememberAgentPreview({ conversationId: "conversation-1", versionId: "version-1" });

      const [entry] = [...redis.store.values()];

      expect(entry?.expire).toEqual(AGENT_PREVIEW_MEMORY);
      expect(Duration.lessThanOrEqualTo(AGENT_PREVIEW_MEMORY, Duration.days(30))).toBe(true);
    }).pipe(Effect.provide(redis.layer));
  });
});
