import type { ModelProvider } from "@reintersect/database";
import type { AIProviderCause } from "#errors/index";
import type { CredentialOwner, ModelAccount } from "#types/modelAuth";
import {
  Array,
  Clock,
  Data,
  Duration,
  Effect,
  Match,
  Option,
  Order,
  Predicate,
  type Record,
} from "effect";
import { isRetryableProviderFailure } from "#ai/vercelSdk/providerFailure/index";
import { clearBinding, readBinding } from "#services/modelAccounts/binding";
import { modelFamily } from "#services/modelAccounts/modelFamily";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export type AccountFailover = Data.TaggedEnum<{
  Limit: { readonly until: Date };
  LimitModel: { readonly until: Date };
  Revoked: Record.ReadonlyRecord<never, never>;
  SkipOnce: Record.ReadonlyRecord<never, never>;
}>;

export const AccountFailover = Data.taggedEnum<AccountFailover>();

const USAGE_LIMIT_FALLBACK = Duration.minutes(15);

const RATE_LIMIT_FALLBACK = Duration.seconds(60);

const after = (now: number, delay: Duration.DurationInput) =>
  new Date(now + Duration.toMillis(delay));

const resetDate = (resetsAt: Option.Option<number>) =>
  Option.map(resetsAt, (seconds) => new Date(Duration.toMillis(Duration.seconds(seconds))));

const coversUntil = Order.greaterThanOrEqualTo(Order.Date);

export const usageLimitUntil = (resetsAt: Option.Option<Date>, now: number) =>
  Option.getOrElse(resetsAt, () => after(now, USAGE_LIMIT_FALLBACK));

export const failoverDecision = (
  cause: AIProviderCause,
  now: number,
): Option.Option<AccountFailover> =>
  Match.valueTags(cause, {
    AIProviderUsageLimitReachedCause: ({ resetsAt, scope }) => {
      const until = usageLimitUntil(resetDate(resetsAt), now);

      return Option.some(
        scope === "model"
          ? AccountFailover.LimitModel({ until })
          : AccountFailover.Limit({ until }),
      );
    },
    AIProviderRateLimitedCause: (rateLimited) =>
      Option.liftPredicate(rateLimited, Predicate.not(isRetryableProviderFailure)).pipe(
        Option.map(({ resetsAt, retryAfterMillis }) =>
          AccountFailover.Limit({
            until: resetDate(resetsAt).pipe(
              Option.orElse(() => Option.map(retryAfterMillis, (millis) => after(now, millis))),
              Option.getOrElse(() => after(now, RATE_LIMIT_FALLBACK)),
            ),
          }),
        ),
      ),
    AIProviderCredentialsRejectedCause: ({ revoked }) =>
      Option.some(revoked ? AccountFailover.Revoked() : AccountFailover.SkipOnce()),
    AIProviderBillingCause: () => Option.some(AccountFailover.SkipOnce()),
    AIProviderOverloadedCause: () => Option.none(),
    AIProviderRequestRejectedCause: () => Option.none(),
    AIProviderUnavailableCause: () => Option.none(),
  });

export interface MarkFailedAccountOptions {
  readonly owner: CredentialOwner;
  readonly accountId: string;
  readonly family: Option.Option<string>;
  readonly decision: AccountFailover;
}

export const markFailedAccount = Effect.fn("ModelAccounts.markFailedAccount")(function* ({
  owner,
  accountId,
  family,
  decision,
}: MarkFailedAccountOptions) {
  const umc = yield* UserModelCredentialsProvider;

  yield* AccountFailover.$match(decision, {
    Limit: ({ until }) => umc.markLimited({ owner, accountId, until, family: Option.none() }),
    LimitModel: ({ until }) => umc.markLimited({ owner, accountId, until, family }),
    Revoked: () => umc.markRevoked({ owner, accountId }),
    SkipOnce: () => Effect.void,
  }).pipe(
    Effect.catchTag("UserModelCredentialsProviderError", (markError) =>
      Effect.logWarning("Failed to mark the model account", { accountId, error: markError }),
    ),
  );
});

interface BlockedLongerOptions {
  readonly account: ModelAccount;
  readonly family: Option.Option<string>;
  readonly decision: AccountFailover;
}

const blockedLonger = ({ account, family, decision }: BlockedLongerOptions) =>
  AccountFailover.$match(decision, {
    Limit: ({ until }) =>
      Option.exists(account.limitedUntil, (current) => coversUntil(current, until)),
    LimitModel: ({ until }) =>
      Option.flatMap(family, (name) =>
        Array.findFirst(account.scoped, (limit) => limit.family === name),
      ).pipe(
        Option.flatMap(({ limitedUntil }) => limitedUntil),
        Option.exists((current) => coversUntil(current, until)),
      ),
    Revoked: () => Option.isSome(account.refreshFailedAt),
    SkipOnce: () => true,
  });

export interface MarkBoundAccountOptions extends MarkFailedAccountOptions {
  readonly provider: ModelProvider;
  readonly affinityKey: Option.Option<string>;
}

export const markBoundAccount = Effect.fn("ModelAccounts.markBoundAccount")(function* ({
  provider,
  affinityKey,
  ...mark
}: MarkBoundAccountOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const { owner, accountId, family, decision } = mark;
  const unreadable = (errorTag: string) =>
    Effect.logWarning("Marking a model account without reading its current limit", {
      accountId,
      errorTag,
    }).pipe(Effect.as<readonly ModelAccount[]>([]));
  const accounts = yield* umc.listAccounts({ owner, credentialsType: provider }).pipe(
    Effect.catchTags({
      UserModelCredentialsProviderError: (error) => unreadable(error._tag),
      UserModelCredentialsAdapterError: (error) => unreadable(error._tag),
      LocalModelCredentialsStaleError: (error) => unreadable(error._tag),
      LocalModelCredentialsUnreadableError: (error) => unreadable(error._tag),
    }),
  );
  const alreadyBlocked = Array.findFirst(accounts, ({ id }) => id === accountId).pipe(
    Option.exists((account) => blockedLonger({ account, family, decision })),
  );

  yield* markFailedAccount(mark).pipe(Effect.unless(() => alreadyBlocked));
  yield* Effect.transposeMapOption(affinityKey, (key) =>
    clearBinding({ owner, provider, affinityKey: key, accountId }),
  ).pipe(Effect.unless(() => AccountFailover.$is("SkipOnce")(decision)));

  yield* Effect.annotateCurrentSpan({
    "model_accounts.account_id": accountId,
    "model_accounts.decision": decision._tag,
    "model_accounts.already_blocked": alreadyBlocked,
  });
});

export interface MarkBoundAccountAfterFailureOptions {
  readonly owner: CredentialOwner;
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly affinityKey: string;
  readonly cause: AIProviderCause;
}

export const markBoundAccountAfterFailure = Effect.fn("ModelAccounts.markBoundAccountAfterFailure")(
  function* ({
    owner,
    provider,
    modelId,
    affinityKey,
    cause,
  }: MarkBoundAccountAfterFailureOptions) {
    const now = yield* Clock.currentTimeMillis;

    const decision = failoverDecision(cause, now);

    if (Option.isNone(decision)) return;

    const bound = yield* readBinding({ owner, provider, affinityKey });

    yield* Effect.transposeMapOption(bound, (accountId) =>
      markBoundAccount({
        owner,
        provider,
        accountId,
        affinityKey: Option.some(affinityKey),
        family: modelFamily(provider, modelId),
        decision: decision.value,
      }),
    );
  },
);
