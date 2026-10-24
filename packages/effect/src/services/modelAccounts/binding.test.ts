import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Layer, Option } from "effect";
import { RedisError, RedisGetCause } from "#errors/index";
import {
  BINDING_TTL,
  bindingKey,
  clearBinding,
  readBinding,
  writeBinding,
} from "#services/modelAccounts/binding";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import { CredentialOwner } from "#types/modelAuth";

const BINDING = {
  owner: CredentialOwner.User({ userId: "user-1" }),
  provider: "AnthropicClaudeCode",
  affinityKey: "conversation-1",
} as const;

const TTL_TOLERANCE_MILLIS = 2000;

const redisFailure = new RedisError({ cause: new RedisGetCause({ message: "Redis unavailable" }) });

const FailingRedisLayer = Layer.succeed(RedisClientService, {
  get: () => Effect.fail(redisFailure),
  set: () => Effect.fail(redisFailure),
  expire: () => Effect.fail(redisFailure),
} as never);

describe("model account binding", () => {
  it.effect("stores the account under the conversation key for an hour", () =>
    Effect.gen(function* () {
      const key = bindingKey(BINDING);

      yield* writeBinding({ ...BINDING, accountId: "account-a" });

      const stored = yield* runRedisCommand((redis) => redis.get(key));
      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(key).toBe("reintersect::{model-account}::user-1::AnthropicClaudeCode::conversation-1");
      expect(stored).toBe("account-a");
      expect(ttl).toBeGreaterThan(Duration.toMillis(BINDING_TTL) - TTL_TOLERANCE_MILLIS);
      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-a"));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("refreshes the expiry when a binding is read", () =>
    Effect.gen(function* () {
      const key = bindingKey(BINDING);

      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* runRedisCommand((redis) => redis.pexpire(key, 60_000));

      const bound = yield* readBinding(BINDING);
      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(bound).toEqual(Option.some("account-a"));
      expect(ttl).toBeGreaterThan(Duration.toMillis(BINDING_TTL) - TTL_TOLERANCE_MILLIS);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads none for an unbound conversation without creating a key", () =>
    Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });

      const other = { ...BINDING, affinityKey: "conversation-2" };
      const bound = yield* readBinding(other);
      const exists = yield* runRedisCommand((redis) => redis.exists(bindingKey(other)));

      expect(bound).toEqual(Option.none());
      expect(exists).toBe(0);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("replaces the account when the binding is rewritten", () =>
    Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* writeBinding({ ...BINDING, accountId: "account-b" });

      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-b"));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads none and writes nothing without Redis", () =>
    Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });

      expect(yield* readBinding(BINDING)).toEqual(Option.none());
    }),
  );

  it.effect("swallows Redis failures", () =>
    Effect.gen(function* () {
      const written = yield* Effect.exit(writeBinding({ ...BINDING, accountId: "account-a" }));
      const cleared = yield* Effect.exit(clearBinding({ ...BINDING, accountId: "account-a" }));

      const bound = yield* readBinding(BINDING);

      expect(Exit.isSuccess(written)).toBe(true);
      expect(Exit.isSuccess(cleared)).toBe(true);
      expect(bound).toEqual(Option.none());
    }).pipe(Effect.provide(FailingRedisLayer)),
  );

  it.effect("clears a binding only while it still points at the account", () =>
    Effect.gen(function* () {
      const other = { ...BINDING, affinityKey: "conversation-2" };

      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* writeBinding({ ...other, accountId: "account-b" });
      yield* clearBinding({ ...BINDING, accountId: "account-a" });
      yield* clearBinding({ ...other, accountId: "account-a" });

      expect(yield* readBinding(BINDING)).toEqual(Option.none());
      expect(yield* readBinding(other)).toEqual(Option.some("account-b"));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("keeps a workspace binding apart from a member binding with the same id", () =>
    Effect.gen(function* () {
      const workspace = {
        ...BINDING,
        owner: CredentialOwner.Workspace({ organizationId: "user-1" }),
      };

      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* writeBinding({ ...workspace, accountId: "account-b" });

      expect(bindingKey(workspace)).toBe(
        "reintersect::{model-account}::ws::user-1::AnthropicClaudeCode::conversation-1",
      );
      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-a"));
      expect(yield* readBinding(workspace)).toEqual(Option.some("account-b"));
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
