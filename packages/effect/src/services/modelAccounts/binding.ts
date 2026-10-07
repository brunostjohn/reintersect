import type { ModelProvider } from "@reintersect/database";
import { Duration, Effect, Option } from "effect";
import { RedisClientService } from "#services/redis";

export const BINDING_TTL = Duration.hours(1);

export interface BindingOptions {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly affinityKey: string;
}

export const bindingKey = ({ userId, provider, affinityKey }: BindingOptions) =>
  `reintersect::{model-account}::${userId}::${provider}::${affinityKey}`;

export const readBinding = Effect.fn("ModelAccounts.readBinding")(function* (
  options: BindingOptions,
) {
  const redis = yield* Effect.serviceOption(RedisClientService);

  const key = bindingKey(options);
  const accountId = yield* Option.match(redis, {
    onNone: () => Effect.succeed(null),
    onSome: (client) =>
      client.get(key).pipe(
        Effect.tap((bound) => Effect.when(client.expire(key, BINDING_TTL), () => bound !== null)),
        Effect.catchTag("RedisError", (error) =>
          Effect.logWarning("Failed to read the model account binding", error).pipe(
            Effect.as(null),
          ),
        ),
      ),
  });

  return Option.fromNullable(accountId);
});

export interface WriteBindingOptions extends BindingOptions {
  readonly accountId: string;
}

export const writeBinding = Effect.fn("ModelAccounts.writeBinding")(function* ({
  accountId,
  ...binding
}: WriteBindingOptions) {
  const redis = yield* Effect.serviceOption(RedisClientService);

  yield* Option.match(redis, {
    onNone: () => Effect.void,
    onSome: (client) =>
      client
        .set(bindingKey(binding), accountId, { expire: BINDING_TTL })
        .pipe(
          Effect.catchTag("RedisError", (error) =>
            Effect.logWarning("Failed to write the model account binding", error),
          ),
        ),
  });
});

export const clearBinding = Effect.fn("ModelAccounts.clearBinding")(function* ({
  accountId,
  ...binding
}: WriteBindingOptions) {
  const redis = yield* Effect.serviceOption(RedisClientService);

  const key = bindingKey(binding);

  yield* Option.match(redis, {
    onNone: () => Effect.void,
    onSome: (client) =>
      client.get(key).pipe(
        Effect.flatMap((bound) => Effect.when(client.delete(key), () => bound === accountId)),
        Effect.catchTag("RedisError", (error) =>
          Effect.logWarning("Failed to clear the model account binding", error),
        ),
      ),
  });
});
