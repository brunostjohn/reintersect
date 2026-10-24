import type {
  LocalModelCredentialsStaleError,
  LocalModelCredentialsUnreadableError,
  UserModelCredentialsAdapterError,
  UserModelCredentialsProviderError,
} from "@reintersect/effect/errors";
import { ModelProvider } from "@reintersect/database";
import { GenericError, UserModelCredentials } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";

const USAGE_FRESH_FOR = Duration.seconds(60);

const USAGE_FETCH_CONCURRENCY = 2;

const USAGE_PROVIDERS = [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex];

type AccountRefreshFailure =
  | UserModelCredentialsProviderError
  | UserModelCredentialsAdapterError
  | LocalModelCredentialsStaleError
  | LocalModelCredentialsUnreadableError;

interface AccountTarget {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly accountId: string;
}

const skipFailedAccount =
  (message: string) =>
  (
    effect: Effect.Effect<
      boolean,
      AccountRefreshFailure,
      UserModelCredentials.UserModelCredentialsProvider
    >,
    { provider, accountId }: AccountTarget,
  ) => {
    const skip = (error: AccountRefreshFailure) =>
      Effect.logWarning(message, { provider, accountId, reason: error._tag }).pipe(
        Effect.as(false),
      );

    return effect.pipe(
      Effect.catchTags({
        UserModelCredentialsProviderError: skip,
        UserModelCredentialsAdapterError: skip,
        LocalModelCredentialsStaleError: skip,
        LocalModelCredentialsUnreadableError: skip,
      }),
    );
  };

const refreshUsage = Effect.fn("model.refreshAccountUsage.usage")(function* ({
  userId,
  provider,
  accountId,
}: AccountTarget) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  const owner = UserModelCredentials.CredentialOwner.User({ userId });
  const usage = yield* umc.fetchAccountUsage({ owner, credentialsType: provider, accountId });

  if (Option.isNone(usage)) return false;

  yield* umc.recordUsage({
    owner,
    accountId,
    usage: usage.value,
    clearsLimit: false,
    throttled: true,
  });

  return true;
}, skipFailedAccount("Skipping a model account whose usage failed to refresh"));

const refreshIdentity = Effect.fn("model.refreshAccountUsage.identity")(function* ({
  userId,
  provider,
  accountId,
}: AccountTarget) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  return yield* umc.refreshAccountIdentity({
    owner: UserModelCredentials.CredentialOwner.User({ userId }),
    credentialsType: provider,
    accountId,
  });
}, skipFailedAccount("Skipping a model account whose identity failed to refresh"));

interface RefreshAccountOptions extends AccountTarget {
  readonly usageDue: boolean;
  readonly identityDue: boolean;
}

const refreshAccount = Effect.fn("model.refreshAccountUsage.account")(function* ({
  usageDue,
  identityDue,
  ...target
}: RefreshAccountOptions) {
  const usageWritten = yield* refreshUsage(target).pipe(Effect.when(() => usageDue));

  yield* refreshIdentity(target).pipe(Effect.when(() => identityDue));

  return Option.getOrElse(usageWritten, () => false);
});

export const refreshAccountUsage = Effect.fn("model.refreshAccountUsage")(function* (
  userId: string,
) {
  const umc = yield* UserModelCredentials.UserModelCredentialsProvider;

  const now = yield* Clock.currentTimeMillis;

  const accounts = yield* Effect.forEach(USAGE_PROVIDERS, (provider) =>
    umc
      .listAccounts({
        owner: UserModelCredentials.CredentialOwner.User({ userId }),
        credentialsType: provider,
      })
      .pipe(
        Effect.tap((listed) =>
          Effect.annotateCurrentSpan(`model_accounts.${provider}`, listed.length),
        ),
      ),
  ).pipe(
    Effect.map(Array.flatten),
    Effect.tapError((error) => Effect.logError("Failed to list model accounts", error)),
    Effect.mapError(() => new GenericError({ message: "Failed to list model accounts" })),
  );

  const due = pipe(
    accounts,
    Array.filter((account) => Option.isNone(account.refreshFailedAt)),
    Array.map((account) => ({
      userId,
      provider: account.provider,
      accountId: account.id,
      usageDue: !Option.exists(
        account.usageObservedAt,
        (observedAt) => now - observedAt.getTime() < Duration.toMillis(USAGE_FRESH_FOR),
      ),
      identityDue: Option.isNone(account.kind),
    })),
    Array.filter(({ usageDue, identityDue }) => usageDue || identityDue),
  );

  const written = yield* Effect.forEach(due, (target) => refreshAccount(target), {
    concurrency: USAGE_FETCH_CONCURRENCY,
  });

  const refreshed = Array.countBy(written, (wrote) => wrote);

  yield* Effect.annotateCurrentSpan({
    "model_accounts.due": due.length,
    "model_accounts.identity_due": Array.countBy(due, ({ identityDue }) => identityDue),
    "model_accounts.refreshed": refreshed,
  });

  return { refreshed };
});
