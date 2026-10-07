import type { ModelProvider } from "@reintersect/database";
import { Array, Match, Option, Schema } from "effect";
import {
  AIProviderBillingCause,
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
  AIProviderUsageLimitReachedCause,
  AiMessageStreamOpaqueCause,
} from "#errors/index";
import { providerErrorText } from "#services/aiObservability/redactedError";

const STATUS = /\b(?:HTTP|API Error:?|status:?)\s+(\d{3})\b/i;
const OVERLOADED = /overloaded|at capacity/i;
const CREDENTIALS =
  /authentication_failed|authentication_error|oauth_org_not_allowed|oauth token|invalid api key|run \/login|invalid_grant/i;
const REVOKED = /revoked|invalid_grant/i;
const USAGE_LIMIT =
  /usage limit|hit your (?:[\w-]+ )?limit|(?:session|weekly|5-hour|five-hour) limit/i;
const BILLING =
  /billing|credit balance|out of credits|credits_required|extra usage|quota exceeded|spend cap|upgrade to plus:/i;
const RATE_LIMIT = /rate.?limit|too many requests|slow.?down/i;
const UNAVAILABLE = /server_error|api_error|high demand/i;
const REJECTION_CODES = ["invalid_request", "model_not_found", "request_too_large"];

const FailureText = Schema.Union(
  Schema.String,
  Schema.Struct({ message: Schema.String }).pipe(Schema.pluck("message")),
);

interface HarnessFailure {
  readonly provider: ModelProvider;
  readonly text: string;
  readonly status: Option.Option<number>;
  readonly rejectionCode: Option.Option<string>;
  readonly originalError: Option.Option<unknown>;
}

const statusIs = (failure: HarnessFailure, predicate: (status: number) => boolean) =>
  Option.exists(failure.status, predicate);

const classify = (failure: HarnessFailure) => {
  const { provider, status, originalError } = failure;

  return Match.value(failure).pipe(
    Match.when(
      (candidate) => statusIs(candidate, (code) => code === 529) || OVERLOADED.test(candidate.text),
      () =>
        new AIProviderOverloadedCause({
          provider,
          status,
          retryAfterMillis: Option.none(),
          originalError,
          message: "The harness reported the model as overloaded",
        }),
    ),
    Match.when(
      (candidate) =>
        statusIs(candidate, (code) => code === 401 || code === 403) ||
        CREDENTIALS.test(candidate.text),
      (candidate) =>
        new AIProviderCredentialsRejectedCause({
          provider,
          status,
          revoked: REVOKED.test(candidate.text),
          originalError,
          message: "The harness reported the stored credentials as rejected",
        }),
    ),
    Match.when(
      (candidate) => USAGE_LIMIT.test(candidate.text),
      () =>
        new AIProviderUsageLimitReachedCause({
          provider,
          window: "unknown",
          scope: "account",
          planType: Option.none(),
          resetsAt: Option.none(),
          promoMessage: Option.none(),
          accountsExhausted: Option.none(),
          originalError,
          message: "The harness reported the plan usage limit as reached",
        }),
    ),
    Match.when(
      (candidate) => BILLING.test(candidate.text),
      () =>
        new AIProviderBillingCause({
          provider,
          status,
          originalError,
          message: "The harness reported that the plan does not cover the request",
        }),
    ),
    Match.when(
      (candidate) => statusIs(candidate, (code) => code === 429) || RATE_LIMIT.test(candidate.text),
      () =>
        new AIProviderRateLimitedCause({
          provider,
          status,
          window: "unknown",
          resetsAt: Option.none(),
          retryAfterMillis: Option.none(),
          originalError,
          message: "The harness reported the account as rate limited",
        }),
    ),
    Match.when(
      (candidate) =>
        statusIs(candidate, (code) => code === 408 || code >= 500) ||
        UNAVAILABLE.test(candidate.text),
      () =>
        new AIProviderUnavailableCause({
          provider,
          status,
          originalError,
          message: "The harness reported that the provider could not serve the request",
        }),
    ),
    Match.when(
      (candidate) =>
        statusIs(candidate, (code) => code >= 400) || Option.isSome(candidate.rejectionCode),
      (candidate) =>
        new AIProviderRequestRejectedCause({
          provider,
          status,
          providerErrorType: candidate.rejectionCode,
          providerMessage: providerErrorText(candidate.text),
          originalError,
          message: "The harness reported the request as rejected",
        }),
    ),
    Match.orElse(
      () =>
        new AiMessageStreamOpaqueCause({
          message: "The harness reported a failure it did not classify",
          originalError,
        }),
    ),
  );
};

export interface ClassifyHarnessFailureOptions {
  readonly error: unknown;
  readonly provider: ModelProvider;
}

export const classifyHarnessFailure = ({ error, provider }: ClassifyHarnessFailureOptions) => {
  const text = Schema.decodeUnknownOption(FailureText)(error).pipe(Option.getOrElse(() => ""));

  return classify({
    provider,
    text,
    status: Option.fromNullable(STATUS.exec(text)?.[1]).pipe(Option.map(Number)),
    rejectionCode: Array.findFirst(REJECTION_CODES, (code) => text.includes(code)),
    originalError: Option.some(error),
  });
};
