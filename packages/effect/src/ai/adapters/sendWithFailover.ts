import type { ModelProvider } from "@reintersect/database";
import type { FailedResponse, FailoverState } from "#ai/adapters/failoverAttempt";
import type { AIProviderCause } from "#errors/index";
import type {
  AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  CredentialOwner,
} from "#types/modelAuth";
import { Array, Effect, HashSet, Option, Ref } from "effect";
import {
  AccountFailedOver,
  failedAttempt,
  rebuildResponse,
  SendRejected,
} from "#ai/adapters/failoverAttempt";
import { readUsageSnapshot } from "#ai/adapters/usageHeaders";
import { ModelCredentialsMissingError } from "#errors/index";
import { modelFamily } from "#services/modelAccounts/modelFamily";
import { selectAccount } from "#services/modelAccounts/select";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

const MAX_ACCOUNT_FAILOVERS = 8;

const EXHAUSTED_ACCOUNTS_HEADER = "x-reintersect-exhausted-accounts";

const LIMIT_CAUSES: readonly AIProviderCause["_tag"][] = [
  "AIProviderUsageLimitReachedCause",
  "AIProviderRateLimitedCause",
];

const isLimitCause = (tag: AIProviderCause["_tag"]) => Array.contains(LIMIT_CAUSES, tag);

const exhaustedResponse = (failure: FailedResponse, failedOver: number) => {
  if (failedOver < 2) return rebuildResponse(failure);

  const headers = new Headers(failure.headers);
  headers.set(EXHAUSTED_ACCOUNTS_HEADER, String(failedOver));

  return rebuildResponse({ ...failure, headers });
};

interface ObservedUsageOptions {
  readonly provider: ModelProvider;
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly modelId: Option.Option<string>;
  readonly headers: Headers;
}

const recordObservedUsage = Effect.fn("ModelAccounts.recordObservedUsage")(function* ({
  provider,
  owner,
  accountId,
  modelId,
  headers,
}: ObservedUsageOptions) {
  const umc = yield* UserModelCredentialsProvider;

  yield* Option.match(readUsageSnapshot({ provider, headers, modelId }), {
    onNone: () => Effect.void,
    onSome: (usage) =>
      umc.recordUsage({ owner, accountId, usage, clearsLimit: true, throttled: true }).pipe(
        Effect.catchTag("UserModelCredentialsProviderError", (error) =>
          Effect.logWarning("Failed to record model account usage", { accountId, error }),
        ),
        Effect.forkDaemon,
        Effect.asVoid,
      ),
  });
});

export interface SendWithFailoverOptions<MP extends ModelProvider> {
  readonly provider: MP;
  readonly owner: CredentialOwner;
  readonly modelId: Option.Option<string>;
  readonly affinityKey: Option.Option<string>;
  readonly pinnedAccountId: Option.Option<string>;
  readonly url: string;
  readonly signal: AbortSignal;
  readonly failover: boolean;
  readonly send: (
    credentials: AllPossibleModelAuthTypesWithIgnoredDBAKeys<MP>,
  ) => Promise<Response>;
}

export const sendWithFailover = Effect.fn("ModelAccounts.sendWithFailover")(function* <
  MP extends ModelProvider,
>({
  provider,
  owner,
  modelId,
  affinityKey,
  pinnedAccountId,
  url,
  signal,
  failover,
  send,
}: SendWithFailoverOptions<MP>) {
  const umc = yield* UserModelCredentialsProvider;

  const family = Option.flatMap(modelId, (id) => modelFamily(provider, id));
  const state = yield* Ref.make<FailoverState>({
    excluded: HashSet.empty(),
    best: Option.none(),
    causes: [],
    attempts: 0,
  });

  const exhausted = Effect.flatMap(Ref.get(state), ({ best, causes }) =>
    Option.match(best, {
      onNone: () => Effect.fail(new ModelCredentialsMissingError({ provider })),
      onSome: (failure) =>
        Effect.succeed(exhaustedResponse(failure, Array.filter(causes, isLimitCause).length)),
    }),
  );

  const attempt = Effect.gen(function* () {
    const selected = yield* Option.match(pinnedAccountId, {
      onNone: () =>
        Ref.get(state).pipe(
          Effect.flatMap(({ excluded }) =>
            selectAccount({ owner, provider, modelId, affinityKey, exclude: excluded }),
          ),
          Effect.map(Option.map(({ id }) => id)),
        ),
      onSome: (pinned) => Effect.succeedSome(pinned),
    });

    if (Option.isNone(selected)) return yield* exhausted;

    const accountId = selected.value;
    const credentials = yield* umc.getCredentials({ owner, credentialsType: provider, accountId });

    if (Option.isNone(credentials)) {
      yield* Ref.update(state, (current) => ({
        ...current,
        excluded: HashSet.add(current.excluded, accountId),
      }));

      return yield* new AccountFailedOver();
    }

    yield* Ref.update(state, (current) => ({ ...current, attempts: current.attempts + 1 }));

    const response = yield* Effect.tryPromise({
      try: () => send(credentials.value),
      catch: (rejection) => new SendRejected({ rejection }),
    });

    if (response.ok) {
      yield* recordObservedUsage({
        provider,
        owner,
        accountId,
        modelId,
        headers: response.headers,
      });

      return response;
    }

    if (!failover) return response;

    return yield* failedAttempt({
      provider,
      owner,
      accountId,
      family,
      url,
      signal,
      response,
      state,
    });
  });

  return yield* attempt.pipe(
    Effect.retry({
      while: (error) => error._tag === "AccountFailedOver" && Option.isNone(pinnedAccountId),
      times: MAX_ACCOUNT_FAILOVERS,
    }),
    Effect.catchTags({
      AccountFailedOver: () => exhausted,
      SendRejected: ({ rejection }) => Effect.die(rejection),
    }),
    Effect.ensuring(
      Effect.flatMap(Ref.get(state), ({ attempts, causes }) =>
        Effect.annotateCurrentSpan({
          "model_accounts.provider": provider,
          "model_accounts.pinned": Option.isSome(pinnedAccountId),
          "model_accounts.attempts": attempts,
          "model_accounts.failover_causes": Array.join(causes, ","),
        }),
      ),
    ),
  );
});
