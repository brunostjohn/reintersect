import type { AIProviderLimitScope } from "#errors/index";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Option } from "effect";
import {
  AIProviderBillingCause,
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
  AIProviderUsageLimitReachedCause,
} from "#errors/index";
import { AccountFailover, failoverDecision } from "#services/modelAccounts/failover";

const NOW = Date.parse("2026-09-30T12:00:00Z");
const RESET_SECONDS = Date.parse("2026-09-30T17:00:00Z") / 1000;

const limitAt = (millis: number) => Option.some(AccountFailover.Limit({ until: new Date(millis) }));

const shared = {
  provider: "AnthropicClaudeCode",
  originalError: Option.none(),
  message: "provider failure",
} as const;

interface RateLimitedOptions {
  readonly resetsAt?: number;
  readonly retryAfter?: Duration.Duration;
}

const rateLimited = ({ resetsAt, retryAfter }: RateLimitedOptions) =>
  new AIProviderRateLimitedCause({
    ...shared,
    status: Option.some(429),
    window: "unknown",
    resetsAt: Option.fromNullable(resetsAt),
    retryAfterMillis: Option.map(Option.fromNullable(retryAfter), Duration.toMillis),
  });

const usageLimitReached = (resetsAt?: number, scope: AIProviderLimitScope = "account") =>
  new AIProviderUsageLimitReachedCause({
    ...shared,
    window: "five-hour",
    scope,
    planType: Option.none(),
    resetsAt: Option.fromNullable(resetsAt),
    promoMessage: Option.none(),
    accountsExhausted: Option.none(),
  });

const credentialsRejected = (revoked: boolean) =>
  new AIProviderCredentialsRejectedCause({ ...shared, status: Option.some(401), revoked });

describe("failoverDecision", () => {
  it("limits a usage-limited account until its reset", () => {
    expect(failoverDecision(usageLimitReached(RESET_SECONDS), NOW)).toEqual(
      limitAt(RESET_SECONDS * 1000),
    );
  });

  it("limits a usage-limited account for fifteen minutes without a known reset", () => {
    expect(failoverDecision(usageLimitReached(), NOW)).toEqual(
      limitAt(NOW + Duration.toMillis(Duration.minutes(15))),
    );
  });

  it("limits only the model when the usage limit is scoped to it", () => {
    expect(failoverDecision(usageLimitReached(RESET_SECONDS, "model"), NOW)).toEqual(
      Option.some(AccountFailover.LimitModel({ until: new Date(RESET_SECONDS * 1000) })),
    );
    expect(failoverDecision(usageLimitReached(undefined, "model"), NOW)).toEqual(
      Option.some(
        AccountFailover.LimitModel({
          until: new Date(NOW + Duration.toMillis(Duration.minutes(15))),
        }),
      ),
    );
  });

  it("stays on the account for a short retryable rate limit", () => {
    const decision = failoverDecision(rateLimited({ retryAfter: Duration.seconds(10) }), NOW);

    expect(decision).toEqual(Option.none());
  });

  it("limits a long rate limit until the retry delay passes", () => {
    const decision = failoverDecision(rateLimited({ retryAfter: Duration.seconds(120) }), NOW);

    expect(decision).toEqual(limitAt(NOW + Duration.toMillis(Duration.seconds(120))));
  });

  it("prefers the reported reset over the retry delay", () => {
    const decision = failoverDecision(
      rateLimited({ resetsAt: RESET_SECONDS, retryAfter: Duration.seconds(120) }),
      NOW,
    );

    expect(decision).toEqual(limitAt(RESET_SECONDS * 1000));
  });

  it("limits a rate limit without timing for a minute", () => {
    expect(failoverDecision(rateLimited({}), NOW)).toEqual(
      limitAt(NOW + Duration.toMillis(Duration.seconds(60))),
    );
  });

  it("marks revoked credentials and skips rejected ones once", () => {
    expect(failoverDecision(credentialsRejected(true), NOW)).toEqual(
      Option.some(AccountFailover.Revoked()),
    );
    expect(failoverDecision(credentialsRejected(false), NOW)).toEqual(
      Option.some(AccountFailover.SkipOnce()),
    );
  });

  it("skips an account with a billing failure once", () => {
    const billing = new AIProviderBillingCause({ ...shared, status: Option.some(402) });

    expect(failoverDecision(billing, NOW)).toEqual(Option.some(AccountFailover.SkipOnce()));
  });

  it("does not fail over on overloaded, unavailable, or rejected requests", () => {
    const causes = [
      new AIProviderOverloadedCause({
        ...shared,
        status: Option.some(529),
        retryAfterMillis: Option.none(),
      }),
      new AIProviderUnavailableCause({ ...shared, status: Option.some(503) }),
      new AIProviderRequestRejectedCause({
        ...shared,
        status: Option.some(400),
        providerErrorType: Option.some("invalid_request_error"),
      }),
    ];

    for (const cause of causes) {
      expect(failoverDecision(cause, NOW)).toEqual(Option.none());
    }
  });
});
