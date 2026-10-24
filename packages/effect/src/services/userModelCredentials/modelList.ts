import type { ModelProvider } from "@reintersect/database";
import type { CredentialOwner } from "#types/modelAuth";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { GenericError, ModelCredentialsMissingError } from "#errors/index";
import { ModelDetails } from "#schema/modelDetails";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "./context";

export interface ListUserModelsOptions {
  readonly provider: ModelProvider;
  readonly owner: CredentialOwner;
}

export interface CachedAccountModelsOptions {
  readonly provider: ModelProvider;
  readonly accountId: string;
}

export interface ListAccountModelsOptions extends CachedAccountModelsOptions {
  readonly owner: CredentialOwner;
}

const NO_MODELS: readonly ModelDetails[] = [];

const MODEL_LIST_TTL = Duration.hours(1);

const ACCOUNT_LISTING_CONCURRENCY = 4;

const CachedModelList = Schema.Array(ModelDetails);

const modelListKey = ({ provider, accountId }: CachedAccountModelsOptions) =>
  `reintersect::{models}::${provider}::${accountId}`;

export const cachedAccountModels = Effect.fn("UserModelCredentials.modelList.read")(function* (
  options: CachedAccountModelsOptions,
) {
  const redis = yield* RedisClientService;

  const cached = yield* redis
    .get(modelListKey(options))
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
  options: CachedAccountModelsOptions,
  models: readonly ModelDetails[],
) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(modelListKey(options), models, { expire: MODEL_LIST_TTL })
    .pipe(
      Effect.catchTag("RedisError", (error) =>
        Effect.logWarning("Failed to cache the model list", error),
      ),
    );
});

export const listAccountModels = Effect.fn("UserModelCredentials.modelList.account")(function* ({
  provider,
  accountId,
  owner,
}: ListAccountModelsOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const cached = yield* cachedAccountModels({ provider, accountId });

  if (Option.isSome(cached)) return cached.value;

  const credentials = yield* umc.getCredentials({ credentialsType: provider, owner, accountId });

  if (Option.isNone(credentials)) return NO_MODELS;

  const models = yield* umc.listModels(provider, credentials.value);

  yield* writeCachedModels({ provider, accountId }, models);

  return models;
});

export const listUserModels = Effect.fn("UserModelCredentials.listUserModels")(function* ({
  provider,
  owner,
}: ListUserModelsOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const accounts = yield* umc.listAccounts({ credentialsType: provider, owner }).pipe(
    Effect.tapError((error) => Effect.logError("Failed to list model accounts", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to list model accounts" })),
  );

  const usable = Array.filter(accounts, (account) => Option.isNone(account.refreshFailedAt));

  if (Array.isEmptyReadonlyArray(usable)) {
    return yield* new ModelCredentialsMissingError({ provider });
  }

  const listings = yield* Effect.forEach(
    usable,
    (account) =>
      listAccountModels({ provider, accountId: account.id, owner }).pipe(
        Effect.tapError((error) =>
          Effect.logWarning("Skipping a model account whose models failed to load", {
            provider,
            accountId: account.id,
            error,
          }),
        ),
        Effect.option,
      ),
    { concurrency: ACCOUNT_LISTING_CONCURRENCY },
  );

  const listed = Array.getSomes(listings);

  yield* Effect.annotateCurrentSpan({
    "model_accounts.provider": provider,
    "model_accounts.usable": usable.length,
    "model_accounts.listed": listed.length,
  });

  if (Array.isEmptyReadonlyArray(listed)) {
    return yield* new GenericError({ message: "Failed to list models" });
  }

  return {
    models: Array.dedupeWith(Array.flatten(listed), (left, right) => left.id === right.id),
  };
});
