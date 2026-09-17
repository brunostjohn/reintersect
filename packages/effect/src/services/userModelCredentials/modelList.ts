import type { ModelProvider } from "@reintersect/database";
import { Duration, Effect, Option, Schema } from "effect";
import { GenericError, ModelCredentialsMissingError } from "#errors/index";
import { ModelDetails } from "#schema/modelDetails";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "./context";

export interface ListUserModelsOptions {
  readonly provider: ModelProvider;
  readonly userId: string;
}

const MODEL_LIST_TTL = Duration.hours(1);

const CachedModelList = Schema.Array(ModelDetails);

const modelListKey = (provider: ModelProvider, credentialsId: string) =>
  `reintersect::{models}::${provider}::${credentialsId}`;

const readCachedModels = Effect.fn("UserModelCredentials.modelList.read")(function* (key: string) {
  const redis = yield* RedisClientService;

  const cached = yield* redis
    .get(key)
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to read the cached model list", error).pipe(Effect.as(null)),
      ),
    );

  return Option.fromNullable(cached).pipe(
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(CachedModelList))),
  );
});

const writeCachedModels = Effect.fn("UserModelCredentials.modelList.write")(function* (
  key: string,
  models: readonly ModelDetails[],
) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(key, models, { expire: MODEL_LIST_TTL })
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to cache the model list", error),
      ),
    );
});

export const listUserModels = Effect.fn("UserModelCredentials.listUserModels")(function* ({
  provider,
  userId,
}: ListUserModelsOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const credentials = yield* umc.getCredentials({ credentialsType: provider, userId }).pipe(
    Effect.tapError((error) => Effect.logError("Failed to get credentials", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to get credentials" })),
    Effect.flatMap(
      Option.match({
        onNone: () => new ModelCredentialsMissingError({ provider }),
        onSome: Effect.succeed,
      }),
    ),
  );

  const cacheKey = modelListKey(provider, credentials.id);

  const cached = yield* readCachedModels(cacheKey);

  const models = yield* Option.match(cached, {
    onNone: () =>
      umc.listModels(provider, credentials).pipe(
        Effect.tapError((error) => Effect.logError("Failed to list models", error)),
        Effect.mapError(() => new GenericError({ message: "Failed to list models" })),
        Effect.tap((fetched) => writeCachedModels(cacheKey, fetched)),
      ),
    onSome: Effect.succeed,
  });

  return { credentialsId: credentials.id, models };
});
