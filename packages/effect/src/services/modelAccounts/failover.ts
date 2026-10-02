import type { AIProviderCause } from "#errors/index";
import { Data, Duration, Effect, Match, Option, Predicate, type Record } from "effect";
import { isRetryableProviderFailure } from "#ai/vercelSdk/providerFailure/index";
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

export const failoverDecision = (
  cause: AIProviderCause,
  now: number,
): Option.Option<AccountFailover> =>
  Match.valueTags(cause, {
    AIProviderUsageLimitReachedCause: ({ resetsAt, scope }) => {
      const until = Option.getOrElse(resetDate(resetsAt), () => after(now, USAGE_LIMIT_FALLBACK));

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
  readonly userId: string;
  readonly accountId: string;
  readonly family: Option.Option<string>;
  readonly decision: AccountFailover;
}

export const markFailedAccount = Effect.fn("ModelAccounts.markFailedAccount")(function* ({
  userId,
  accountId,
  family,
  decision,
}: MarkFailedAccountOptions) {
  const umc = yield* UserModelCredentialsProvider;

  yield* AccountFailover.$match(decision, {
    Limit: ({ until }) => umc.markLimited({ userId, accountId, until, family: Option.none() }),
    LimitModel: ({ until }) => umc.markLimited({ userId, accountId, until, family }),
    Revoked: () => umc.markRevoked({ userId, accountId }),
    SkipOnce: () => Effect.void,
  }).pipe(
    Effect.catchTag("UserModelCredentialsProviderError", (markError) =>
      Effect.logWarning("Failed to mark the model account", { accountId, error: markError }),
    ),
  );
});
