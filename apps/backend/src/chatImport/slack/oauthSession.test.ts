import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Layer, Option } from "effect";
import {
  putSlackOAuthHandoff,
  putSlackOAuthState,
  SLACK_OAUTH_SESSION_TTL,
  takeSlackOAuthHandoff,
  takeSlackOAuthState,
} from "./oauthSession";

const makeMemoryRedis = () => {
  const values = new Map<string, string>();
  const expiries = new Map<string, Duration.Duration | undefined>();

  const layer = Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => values.get(key) ?? null),
    set: (key: string, value: string | object, options?: { readonly expire?: Duration.Duration }) =>
      Effect.sync(() => {
        values.set(key, typeof value === "string" ? value : JSON.stringify(value));
        expiries.set(key, options?.expire);
        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (values.delete(key) ? 1 : 0)),
  } as unknown as RedisClientService);

  return { values, expiries, layer };
};

const STATE = {
  importId: "import_1",
  memberId: "member_1",
  orgId: "org_1",
  userId: "user_1",
  returnTo: null,
  reconnect: false,
};

const HANDOFF = {
  importId: "import_1",
  memberId: "member_1",
  orgId: "org_1",
  tokenEnvelope: "v1.envelope",
  botTokenEnvelope: "v1.bot",
  sourceUserId: "U1",
  scopes: ["channels:read"],
  team: { id: "T1", name: "Acme" },
  reconnect: false,
};

describe("Slack OAuth sessions", () => {
  it.effect("stores state for ten minutes under an unguessable nonce and hands it out once", () => {
    const redis = makeMemoryRedis();

    return Effect.gen(function* () {
      const nonce = yield* putSlackOAuthState(STATE);

      expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect([...redis.expiries.values()]).toStrictEqual([SLACK_OAUTH_SESSION_TTL]);
      expect(Duration.toMinutes(SLACK_OAUTH_SESSION_TTL)).toBe(10);

      expect(yield* takeSlackOAuthState(nonce)).toStrictEqual(Option.some(STATE));
      expect(yield* takeSlackOAuthState(nonce)).toStrictEqual(Option.none());
      expect(redis.values.size).toBe(0);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("keeps state and handoff namespaces apart", () => {
    const redis = makeMemoryRedis();

    return Effect.gen(function* () {
      const nonce = yield* putSlackOAuthHandoff(HANDOFF);

      expect(yield* takeSlackOAuthState(nonce)).toStrictEqual(Option.none());
      expect(yield* takeSlackOAuthHandoff(nonce)).toStrictEqual(Option.some(HANDOFF));
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("treats a malformed stored value as missing and still consumes it", () => {
    const redis = makeMemoryRedis();

    return Effect.gen(function* () {
      const nonce = yield* putSlackOAuthHandoff(HANDOFF);

      for (const key of redis.values.keys()) redis.values.set(key, '{"importId":1}');

      expect(yield* takeSlackOAuthHandoff(nonce)).toStrictEqual(Option.none());
      expect(redis.values.size).toBe(0);
    }).pipe(Effect.provide(redis.layer));
  });
});
