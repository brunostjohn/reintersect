import type { AIProviderLimitScope } from "#errors/index";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import {
  AIProviderBillingCause,
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
  AIProviderUsageLimitReachedCause,
} from "#errors/index";
import { readBinding, writeBinding } from "#services/modelAccounts/binding";
import {
  AccountFailover,
  failoverDecision,
  markBoundAccount,
  markBoundAccountAfterFailure,
  usageLimitUntil,
} from "#services/modelAccounts/failover";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { RedisTestLayer } from "#testFixtures/redis";
import { CredentialOwner, type MarkLimitedOptions, type ModelAccount } from "#types/modelAuth";

const NOW = Date.parse("2026-09-30T12:00:00Z");
const RESET_SECONDS = Date.parse("2026-09-30T17:00:00Z") / 1000;
const RESET = new Date(RESET_SECONDS * 1000);
const LATER = new Date("2026-10-02T12:00:00Z");

const OWNER = CredentialOwner.User({ userId: "user-1" });

const BINDING = {
  owner: OWNER,
  provider: "AnthropicClaudeCode",
  affinityKey: "conversation-1",
} as const;

const modelAccount = (id: string, overrides?: Partial<ModelAccount>): ModelAccount => ({
  id,
  provider: "AnthropicClaudeCode",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
  ...overrides,
});

const marksFixture = (accounts: readonly ModelAccount[]) => {
  const limited: Array<MarkLimitedOptions> = [];
  const layer = Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: () => Effect.succeed(accounts),
    markLimited: (options: MarkLimitedOptions) => Effect.sync(() => limited.push(options)),
  } as unknown as typeof UserModelCredentialsProvider.Service);

  return { limited, layer: Layer.merge(layer, RedisTestLayer) };
};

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
        providerMessage: Option.none(),
      }),
    ];

    for (const cause of causes) {
      expect(failoverDecision(cause, NOW)).toEqual(Option.none());
    }
  });
});

describe("usageLimitUntil", () => {
  it("keeps a known reset and falls back to fifteen minutes", () => {
    expect(usageLimitUntil(Option.some(RESET), NOW)).toEqual(RESET);
    expect(usageLimitUntil(Option.none(), NOW)).toEqual(
      new Date(NOW + Duration.toMillis(Duration.minutes(15))),
    );
  });
});

describe("markBoundAccount", () => {
  const mark = (decision: AccountFailover, family = Option.none<string>()) =>
    markBoundAccount({
      owner: BINDING.owner,
      provider: BINDING.provider,
      accountId: "account-a",
      affinityKey: Option.some(BINDING.affinityKey),
      family,
      decision,
    });

  it.effect("marks the account and clears the conversation's binding to it", () => {
    const fixture = marksFixture([modelAccount("account-a")]);

    return Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* mark(AccountFailover.Limit({ until: RESET }));

      expect(fixture.limited).toEqual([
        { owner: OWNER, accountId: "account-a", until: RESET, family: Option.none() },
      ]);
      expect(yield* readBinding(BINDING)).toEqual(Option.none());
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves a binding that already moved to another account", () => {
    const fixture = marksFixture([modelAccount("account-a")]);

    return Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-b" });
      yield* mark(AccountFailover.Limit({ until: RESET }));

      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-b"));
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("never shortens a longer limit the account already carries", () => {
    const fixture = marksFixture([modelAccount("account-a", { limitedUntil: Option.some(LATER) })]);

    return Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* mark(AccountFailover.Limit({ until: RESET }));

      expect(fixture.limited).toEqual([]);
      expect(yield* readBinding(BINDING)).toEqual(Option.none());
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("extends a shorter limit and limits only the family for a model limit", () => {
    const fixture = marksFixture([
      modelAccount("account-a", {
        scoped: [
          {
            family: "fable",
            label: "Fable",
            usedPercent: Option.none(),
            resetsAt: Option.none(),
            limitedUntil: Option.some(RESET),
          },
        ],
      }),
    ]);

    return Effect.gen(function* () {
      yield* mark(AccountFailover.LimitModel({ until: LATER }), Option.some("fable"));
      yield* mark(AccountFailover.LimitModel({ until: RESET }), Option.some("fable"));

      expect(fixture.limited).toEqual([
        { owner: OWNER, accountId: "account-a", until: LATER, family: Option.some("fable") },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("keeps the binding for a skip-once failure", () => {
    const fixture = marksFixture([modelAccount("account-a")]);

    return Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* mark(AccountFailover.SkipOnce());

      expect(fixture.limited).toEqual([]);
      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-a"));
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("markBoundAccountAfterFailure", () => {
  const afterFailure = (cause: Parameters<typeof failoverDecision>[0]) =>
    markBoundAccountAfterFailure({
      owner: BINDING.owner,
      provider: BINDING.provider,
      modelId: "claude-fable-5-1",
      affinityKey: BINDING.affinityKey,
      cause,
    });

  it.effect("marks the bound account when a limit arrives after the response started", () => {
    const fixture = marksFixture([modelAccount("account-a"), modelAccount("account-b")]);

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);
      yield* writeBinding({ ...BINDING, accountId: "account-b" });
      yield* afterFailure(usageLimitReached(RESET_SECONDS, "model"));

      expect(fixture.limited).toEqual([
        { owner: OWNER, accountId: "account-b", until: RESET, family: Option.some("fable") },
      ]);
      expect(yield* readBinding(BINDING)).toEqual(Option.none());
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves the account alone for a failure that does not move accounts", () => {
    const fixture = marksFixture([modelAccount("account-a")]);

    return Effect.gen(function* () {
      yield* writeBinding({ ...BINDING, accountId: "account-a" });
      yield* afterFailure(
        new AIProviderOverloadedCause({
          ...shared,
          status: Option.some(529),
          retryAfterMillis: Option.none(),
        }),
      );

      expect(fixture.limited).toEqual([]);
      expect(yield* readBinding(BINDING)).toEqual(Option.some("account-a"));
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("does nothing when the conversation is not bound", () => {
    const fixture = marksFixture([modelAccount("account-a")]);

    return Effect.gen(function* () {
      yield* afterFailure(usageLimitReached(RESET_SECONDS));

      expect(fixture.limited).toEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});
