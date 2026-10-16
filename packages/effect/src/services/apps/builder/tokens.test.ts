import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Layer, Option, Redacted } from "effect";
import { RedisClientService } from "#services/redis";
import { APP_BUILDER_TOKEN_PREFIX } from "./constants";
import {
  isAppBuilderToken,
  issueAppBuilderToken,
  readAppBuilderToken,
  revokeAppBuilderToken,
} from "./tokens";

const GRANT = {
  memberId: "member_1",
  userId: "user_1",
  workspaceId: "org_1",
  conversationId: "conversation_1",
};

const LIFETIME = Duration.minutes(40);

const memoryRedis = () => {
  const store = new Map<string, { value: string; expire?: Duration.Duration }>();
  const layer = Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => store.get(key)?.value ?? null),
    set: (key: string, value: string, options?: { readonly expire?: Duration.Duration }) =>
      Effect.sync(() => {
        store.set(key, { value, expire: options?.expire });

        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => store.delete(key)),
  } as never);

  return { store, layer };
};

describe("app builder tokens", () => {
  it.effect("issues a prefixed token whose grant reads back until it is revoked", () => {
    const redis = memoryRedis();

    return Effect.gen(function* () {
      const issued = yield* issueAppBuilderToken({ grant: GRANT, lifetime: LIFETIME });

      expect(Redacted.value(issued.token).startsWith(APP_BUILDER_TOKEN_PREFIX)).toBe(true);
      expect(isAppBuilderToken(issued.token)).toBe(true);
      expect(yield* readAppBuilderToken(issued.token)).toEqual(Option.some(GRANT));

      yield* revokeAppBuilderToken(issued.token);

      expect(yield* readAppBuilderToken(issued.token)).toEqual(Option.none());
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("stores only a hash of the token with the requested lifetime", () => {
    const redis = memoryRedis();

    return Effect.gen(function* () {
      const issued = yield* issueAppBuilderToken({ grant: GRANT, lifetime: LIFETIME });
      const [[key, entry] = []] = [...redis.store.entries()];

      expect(key).toMatch(/^reintersect:apps:builder-token:[0-9a-f]{64}$/u);
      expect(key).not.toContain(Redacted.value(issued.token));
      expect(entry?.expire).toEqual(LIFETIME);
      expect(entry?.value).not.toContain(Redacted.value(issued.token));
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("rejects unknown and malformed grants", () => {
    const redis = memoryRedis();

    return Effect.gen(function* () {
      const unknown = Redacted.make(`${APP_BUILDER_TOKEN_PREFIX}unknown`);
      const issued = yield* issueAppBuilderToken({ grant: GRANT, lifetime: LIFETIME });
      const [key] = [...redis.store.keys()];

      redis.store.set(key ?? "", { value: JSON.stringify({ memberId: "member_1" }) });

      expect(yield* readAppBuilderToken(unknown)).toEqual(Option.none());
      expect(yield* readAppBuilderToken(issued.token)).toEqual(Option.none());
      expect(isAppBuilderToken(Redacted.make("reidep_other"))).toBe(false);
    }).pipe(Effect.provide(redis.layer));
  });
});
