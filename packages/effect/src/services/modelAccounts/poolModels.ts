import type { ModelDetails } from "#schema/modelDetails";
import type { ValidatePoolModelSelectionOptions } from "#services/modelAccounts/types";
import { Array, Effect, Option, pipe } from "effect";
import { readWorkspacePool } from "#services/modelAccounts/workspacePool";
import {
  type ListAccountModelsOptions,
  listAccountModels,
} from "#services/userModelCredentials/modelList";

const NO_MODELS: readonly ModelDetails[] = [];

const POOL_LISTING_CONCURRENCY = 4;

export const listPoolModels = Effect.fn("ModelAccounts.listPoolModels")(function* (
  options: ListAccountModelsOptions,
) {
  const skip = (error: { readonly _tag: string }) =>
    Effect.logWarning("Skipping a pool account whose models failed to load", {
      provider: options.provider,
      accountId: options.accountId,
      errorTag: error._tag,
    }).pipe(Effect.as(NO_MODELS));

  return yield* listAccountModels(options).pipe(
    Effect.catchTags({
      UserModelCredentialsProviderError: skip,
      UserModelCredentialsAdapterError: skip,
      LocalModelCredentialsStaleError: skip,
      LocalModelCredentialsUnreadableError: skip,
    }),
  );
});

export const validatePoolModelSelection = Effect.fn("ModelAccounts.validatePoolModelSelection")(
  function* ({ organizationId, provider, modelId }: ValidatePoolModelSelectionOptions) {
    const entries = yield* readWorkspacePool({ organizationId, provider });

    const listings = yield* Effect.forEach(
      entries,
      ({ owner, authId }) => listPoolModels({ owner, provider, accountId: authId }),
      { concurrency: POOL_LISTING_CONCURRENCY },
    );
    const selected = pipe(
      listings,
      Array.flatten,
      Array.findFirst((model) => model.id === modelId),
    );

    yield* Effect.annotateCurrentSpan({
      "model_pool.provider": provider,
      "model_pool.entries": entries.length,
      "model_pool.model_listed": Option.isSome(selected),
    });

    return selected;
  },
);
