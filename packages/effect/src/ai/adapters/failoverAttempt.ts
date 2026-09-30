import type { ModelProvider } from "@reintersect/database";
import type { AIProviderCause } from "#errors/index";
import { APICallError } from "ai";
import { Array, Clock, Effect, HashSet, Match, Option, Order, Ref, Schema } from "effect";
import { classifyProviderFailure } from "#ai/vercelSdk/providerFailure/index";
import { AccountFailover, failoverDecision } from "#services/modelAccounts/failover";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";

export class AccountFailedOver extends Schema.TaggedError<AccountFailedOver>()(
  "AccountFailedOver",
  {},
) {}

export class SendRejected extends Schema.TaggedError<SendRejected>()("SendRejected", {
  rejection: Schema.Defect,
}) {}

export interface FailedResponse {
  readonly text: string;
  readonly status: number;
  readonly statusText: string;
  readonly headers: Headers;
}

interface RememberedFailure extends FailedResponse {
  readonly resetsAt: Option.Option<number>;
}

export interface FailoverState {
  readonly excluded: HashSet.HashSet<string>;
  readonly best: Option.Option<RememberedFailure>;
  readonly causes: readonly AIProviderCause["_tag"][];
  readonly attempts: number;
}

const byEarliestReset = Order.combine(
  Order.mapInput(Order.boolean, ({ resetsAt }: RememberedFailure) => Option.isNone(resetsAt)),
  Order.mapInput(Order.number, ({ resetsAt }: RememberedFailure) =>
    Option.getOrElse(resetsAt, () => 0),
  ),
);

const causeResetsAt = (cause: AIProviderCause) =>
  Match.value(cause).pipe(
    Match.tag(
      "AIProviderUsageLimitReachedCause",
      "AIProviderRateLimitedCause",
      ({ resetsAt }) => resetsAt,
    ),
    Match.orElse(() => Option.none<number>()),
  );

export const rebuildResponse = ({ text, status, statusText, headers }: FailedResponse) =>
  new Response(text, { status, statusText, headers });

interface FailedAttemptOptions {
  readonly provider: ModelProvider;
  readonly userId: string;
  readonly accountId: string;
  readonly family: Option.Option<string>;
  readonly url: string;
  readonly signal: AbortSignal;
  readonly response: Response;
  readonly state: Ref.Ref<FailoverState>;
}

export const failedAttempt = Effect.fn("ModelAccounts.failedAttempt")(function* ({
  provider,
  userId,
  accountId,
  family,
  url,
  signal,
  response,
  state,
}: FailedAttemptOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const text = yield* Effect.tryPromise({
    try: () => response.text(),
    catch: (rejection) => new SendRejected({ rejection }),
  });
  const now = yield* Clock.currentTimeMillis;
  const { status, statusText, headers } = response;
  const failure = { text, status, statusText, headers };

  const error = new APICallError({
    message: statusText,
    url,
    requestBodyValues: {},
    statusCode: status,
    responseHeaders: Object.fromEntries(headers),
    responseBody: text,
    isRetryable: false,
  });
  const failover = classifyProviderFailure({ error, provider, now }).pipe(
    Option.bindTo("cause"),
    Option.bind("decision", (classified) => failoverDecision(classified.cause, now)),
  );

  if (Option.isNone(failover)) return rebuildResponse(failure);

  const { cause, decision } = failover.value;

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
  yield* Ref.update(state, (current) => ({
    ...current,
    excluded: HashSet.add(current.excluded, accountId),
    best: Option.some(
      Array.min(
        Array.append(Option.toArray(current.best), { ...failure, resetsAt: causeResetsAt(cause) }),
        byEarliestReset,
      ),
    ),
    causes: Array.append(current.causes, cause._tag),
  }));

  if (signal.aborted) return rebuildResponse(failure);

  yield* Effect.logInfo("Failing over to another model account", {
    provider,
    accountId,
    cause: cause._tag,
    decision: decision._tag,
  });

  return yield* new AccountFailedOver();
});
