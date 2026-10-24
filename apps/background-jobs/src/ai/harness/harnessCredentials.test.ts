import type { ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderUsageLimitReachedCause,
  HarnessCredentialsMissingError,
  HarnessCredentialsStaleError,
  LocalModelCredentialsStaleError,
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToResponseCause,
  UserModelCredentialsProviderError,
  UserModelCredentialsRefreshContendedCause,
} from "@reintersect/effect/errors";
import {
  BINDING_TTL,
  bindingKey,
  CredentialOwner,
  publishCredentialsRefreshed,
  readBinding,
  UserModelCredentialsProvider,
  writeBinding,
} from "@reintersect/effect/services";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import {
  Cause,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Random,
  Redacted,
  Ref,
  Schedule,
  TestClock,
} from "effect";
import {
  keepCredentialFresh,
  markHarnessAccount,
  resolveHarnessCredentials,
} from "./harnessCredentials";

type CredentialsService = typeof UserModelCredentialsProvider.Service;
type ModelAccount = Effect.Effect.Success<ReturnType<CredentialsService["listAccounts"]>>[number];
type MarkLimitedOptions = Parameters<CredentialsService["markLimited"]>[0];
type MarkRevokedOptions = Parameters<CredentialsService["markRevoked"]>[0];

type CredentialsReply = Effect.Effect<
  Option.Option<{ readonly accessToken: string; readonly accountId: string | null }>,
  unknown
>;

interface CredentialsRequest {
  readonly provider: ModelProvider;
  readonly accountRowId: string;
}

interface CredentialsFixture {
  readonly requested: Array<CredentialsRequest>;
  readonly limited: Array<MarkLimitedOptions>;
  readonly revoked: Array<MarkRevokedOptions>;
  readonly layer: Layer.Layer<UserModelCredentialsProvider>;
}

interface CredentialsFixtureOptions {
  readonly accounts?: ReadonlyArray<ModelAccount>;
  readonly replies: ReadonlyArray<CredentialsReply>;
}

const CONVERSATION_ID = "conversation-1";
const LATER = new Date("2026-10-01T12:00:00Z");

const modelAccount = (
  id: string,
  provider: ModelProvider,
  overrides?: Partial<ModelAccount>,
): ModelAccount => ({
  id,
  provider,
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

const credentialsFixture = ({
  accounts,
  replies,
}: CredentialsFixtureOptions): CredentialsFixture => {
  const requested: Array<CredentialsRequest> = [];
  const limited: Array<MarkLimitedOptions> = [];
  const revoked: Array<MarkRevokedOptions> = [];
  const layer = Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: ({ credentialsType }: { readonly credentialsType: ModelProvider }) =>
      Effect.succeed(accounts ?? [modelAccount(`${credentialsType}-1`, credentialsType)]),
    getCredentials: ({
      credentialsType,
      accountId,
    }: {
      readonly credentialsType: ModelProvider;
      readonly accountId: string;
    }) => {
      requested.push({ provider: credentialsType, accountRowId: accountId });

      return replies[Math.min(requested.length, replies.length) - 1];
    },
    markLimited: (options: MarkLimitedOptions) => Effect.sync(() => limited.push(options)),
    markRevoked: (options: MarkRevokedOptions) => Effect.sync(() => revoked.push(options)),
  } as never);

  return { requested, limited, revoked, layer };
};

const account = (accessToken: string, accountId: string | null = null) =>
  Effect.succeed(Option.some({ accessToken, accountId }));

const rejectedRefresh = Effect.fail(
  new UserModelCredentialsAdapterError({
    cause: new UserModelCredentialsAdapterFailedToResponseCause({ originalError: Option.none() }),
  }),
);

const resolveCodex = resolveHarnessCredentials({
  userId: "user-1",
  kind: "codex",
  conversationId: CONVERSATION_ID,
  modelId: "gpt-5.6-sol",
});

const resolveClaude = resolveHarnessCredentials({
  userId: "user-1",
  kind: "claudeCode",
  conversationId: CONVERSATION_ID,
  modelId: "claude-opus-5-5",
});

const MEMBER = CredentialOwner.User({ userId: "user-1" });

const CODEX_BINDING = {
  owner: MEMBER,
  provider: "OpenAICodex",
  affinityKey: CONVERSATION_ID,
} as const;

const CLAUDE_BINDING = { ...CODEX_BINDING, provider: "AnthropicClaudeCode" } as const;

const TICK = Duration.seconds(60);
const UNJITTERED = Random.fixed([0.5]);
const TTL_TOLERANCE_MILLIS = 2000;
const RESET_SECONDS = Date.parse("2026-10-09T17:00:00Z") / 1000;

const usageLimitCause = (resetsAt: Option.Option<number>) =>
  new AIProviderUsageLimitReachedCause({
    provider: "AnthropicClaudeCode",
    window: "unknown",
    scope: "account",
    planType: Option.none(),
    resetsAt,
    promoMessage: Option.none(),
    accountsExhausted: Option.none(),
    originalError: Option.none(),
    message: "limit",
  });

describe("resolveHarnessCredentials", () => {
  it.effect("reads the account bound to the conversation and its ChatGPT account id", () => {
    const fixture = credentialsFixture({
      accounts: [modelAccount("codex-a", "OpenAICodex"), modelAccount("codex-b", "OpenAICodex")],
      replies: [account("codex-token", "chatgpt-b")],
    });

    return Effect.gen(function* () {
      yield* writeBinding({ ...CODEX_BINDING, accountId: "codex-b" });

      const credentials = yield* resolveCodex;

      expect(credentials.accountRowId).toBe("codex-b");
      expect(Redacted.value(credentials.accessToken)).toBe("codex-token");
      expect(credentials.accountId).toStrictEqual(Option.some("chatgpt-b"));
      expect(fixture.requested).toStrictEqual([
        { provider: "OpenAICodex", accountRowId: "codex-b" },
      ]);
    }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.effect("binds a new conversation to the account it chose", () => {
    const fixture = credentialsFixture({ replies: [account("codex-token", "chatgpt-1")] });

    return Effect.gen(function* () {
      const credentials = yield* resolveCodex;

      expect(credentials.accountRowId).toBe("OpenAICodex-1");
      expect(yield* readBinding(CODEX_BINDING)).toStrictEqual(Option.some("OpenAICodex-1"));
    }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.effect("rebinds the conversation when its bound account is limited", () => {
    const fixture = credentialsFixture({
      accounts: [
        modelAccount("codex-a", "OpenAICodex", { limitedUntil: Option.some(LATER) }),
        modelAccount("codex-b", "OpenAICodex"),
      ],
      replies: [account("codex-token", "chatgpt-b")],
    });

    return Effect.gen(function* () {
      yield* writeBinding({ ...CODEX_BINDING, accountId: "codex-a" });

      const credentials = yield* resolveCodex;

      expect(credentials.accountRowId).toBe("codex-b");
      expect(yield* readBinding(CODEX_BINDING)).toStrictEqual(Option.some("codex-b"));
    }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.effect("returns no ChatGPT account id for a Claude connection", () => {
    const fixture = credentialsFixture({ replies: [account("claude-token")] });

    return Effect.gen(function* () {
      const credentials = yield* resolveClaude;

      expect(credentials.accountId).toStrictEqual(Option.none());
      expect(fixture.requested).toStrictEqual([
        { provider: "AnthropicClaudeCode", accountRowId: "AnthropicClaudeCode-1" },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails as missing when no subscription is linked", () => {
    const fixture = credentialsFixture({ accounts: [], replies: [] });

    return Effect.gen(function* () {
      const error = yield* resolveClaude.pipe(Effect.flip);

      expect(error).toBeInstanceOf(HarnessCredentialsMissingError);
      expect(error.provider).toBe("AnthropicClaudeCode");
      expect(fixture.requested).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails as missing when the chosen account disappears before it is read", () => {
    const fixture = credentialsFixture({ replies: [Effect.succeed(Option.none())] });

    return Effect.gen(function* () {
      const error = yield* resolveClaude.pipe(Effect.flip);

      expect(error).toBeInstanceOf(HarnessCredentialsMissingError);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails as stale when every linked account's login was rejected", () => {
    const fixture = credentialsFixture({
      accounts: [modelAccount("codex-a", "OpenAICodex", { refreshFailedAt: Option.some(LATER) })],
      replies: [],
    });

    return Effect.gen(function* () {
      const error = yield* resolveCodex.pipe(Effect.flip);

      expect(error).toBeInstanceOf(HarnessCredentialsStaleError);
      expect(fixture.requested).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("fails as stale when the refresh is rejected or cannot finish", () =>
    Effect.forEach(
      [
        rejectedRefresh,
        Effect.fail(
          new UserModelCredentialsProviderError({
            cause: new UserModelCredentialsRefreshContendedCause({ originalError: Option.none() }),
          }),
        ),
        Effect.fail(new LocalModelCredentialsStaleError({ provider: "OpenAICodex" })),
      ],
      (reply) => {
        const fixture = credentialsFixture({ replies: [reply] });

        return Effect.gen(function* () {
          const error = yield* resolveCodex.pipe(Effect.flip);

          expect(error).toBeInstanceOf(HarnessCredentialsStaleError);
          expect(error.provider).toBe("OpenAICodex");
        }).pipe(Effect.provide(fixture.layer));
      },
      { discard: true },
    ),
  );

  it.effect("keeps an unexpected defect a defect", () => {
    const fixture = credentialsFixture({ replies: [Effect.die("credentials store exploded")] });

    return Effect.gen(function* () {
      const exit = yield* resolveCodex.pipe(Effect.exit);

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("keepCredentialFresh", () => {
  it.scoped(
    "reissues a rotated token once, ignores an unchanged one and survives a failure",
    () => {
      const fixture = credentialsFixture({
        replies: [account("token-2"), account("token-2"), rejectedRefresh, account("token-3")],
      });

      return Effect.gen(function* () {
        const reissued: Array<string> = [];
        const current = yield* Ref.make(Redacted.make("token-1"));

        yield* keepCredentialFresh({
          userId: "user-1",
          kind: "claudeCode",
          accountRowId: "claude-b",
          conversationId: CONVERSATION_ID,
          current,
          reissue: (next) =>
            Effect.sync(() => {
              reissued.push(Redacted.value(next));
            }),
        });

        expect(fixture.requested).toHaveLength(0);

        yield* TestClock.adjust(TICK);
        yield* Effect.yieldNow();

        expect(reissued).toStrictEqual(["token-2"]);
        expect(Redacted.value(yield* Ref.get(current))).toBe("token-2");

        yield* TestClock.adjust(TICK);
        yield* Effect.yieldNow();

        expect(fixture.requested).toHaveLength(2);
        expect(reissued).toStrictEqual(["token-2"]);

        yield* TestClock.adjust(TICK);
        yield* Effect.yieldNow();

        expect(fixture.requested).toHaveLength(3);
        expect(Redacted.value(yield* Ref.get(current))).toBe("token-2");

        yield* TestClock.adjust(TICK);
        yield* Effect.yieldNow();

        expect(fixture.requested).toHaveLength(4);
        expect(reissued).toStrictEqual(["token-2", "token-3"]);
        expect(Redacted.value(yield* Ref.get(current))).toBe("token-3");
        expect(new Set(fixture.requested.map(({ accountRowId }) => accountRowId))).toStrictEqual(
          new Set(["claude-b"]),
        );
      }).pipe(
        Effect.withRandom(UNJITTERED),
        Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
      );
    },
  );

  it.scoped("keeps the conversation's binding alive while the turn runs", () => {
    const fixture = credentialsFixture({ replies: [account("token-1")] });

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-1"));
      const key = bindingKey(CODEX_BINDING);

      yield* writeBinding({ ...CODEX_BINDING, accountId: "codex-b" });
      yield* runRedisCommand((redis) => redis.pexpire(key, 60_000));
      yield* keepCredentialFresh({
        userId: "user-1",
        kind: "codex",
        accountRowId: "codex-b",
        conversationId: CONVERSATION_ID,
        current,
        reissue: () => Effect.void,
      });

      yield* TestClock.adjust(TICK);
      yield* Effect.yieldNow();

      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(yield* readBinding(CODEX_BINDING)).toStrictEqual(Option.some("codex-b"));
      expect(ttl).toBeGreaterThan(Duration.toMillis(BINDING_TTL) - TTL_TOLERANCE_MILLIS);
      expect(fixture.requested).toStrictEqual([
        { provider: "OpenAICodex", accountRowId: "codex-b" },
      ]);
    }).pipe(
      Effect.withRandom(UNJITTERED),
      Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
    );
  });

  it.scoped("never binds the conversation back once its binding is cleared", () => {
    const fixture = credentialsFixture({ replies: [account("token-1")] });

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-1"));

      yield* keepCredentialFresh({
        userId: "user-1",
        kind: "codex",
        accountRowId: "codex-b",
        conversationId: CONVERSATION_ID,
        current,
        reissue: () => Effect.void,
      });

      yield* TestClock.adjust(TICK);
      yield* Effect.yieldNow();

      expect(yield* readBinding(CODEX_BINDING)).toStrictEqual(Option.none());
    }).pipe(
      Effect.withRandom(UNJITTERED),
      Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
    );
  });

  it.scoped("follows a switch to another account for the refresh loop and the binding", () => {
    const fixture = credentialsFixture({ replies: [account("token-b"), account("token-b-2")] });

    return Effect.gen(function* () {
      const reissued: Array<string> = [];
      const current = yield* Ref.make(Redacted.make("token-a"));

      yield* writeBinding({ ...CLAUDE_BINDING, accountId: "claude-a" });

      const credential = yield* keepCredentialFresh({
        userId: "user-1",
        kind: "claudeCode",
        accountRowId: "claude-a",
        conversationId: CONVERSATION_ID,
        current,
        reissue: (next) => Effect.sync(() => reissued.push(Redacted.value(next))),
      });
      const switched = yield* credential.switchAccount("claude-b", () => Effect.void);

      expect(switched.accountRowId).toBe("claude-b");
      expect(reissued).toStrictEqual(["token-b"]);
      expect(Redacted.value(yield* Ref.get(current))).toBe("token-b");
      expect(yield* credential.currentAccount).toBe("claude-b");
      expect(yield* readBinding(CLAUDE_BINDING)).toStrictEqual(Option.some("claude-b"));

      yield* TestClock.adjust(TICK);
      yield* Effect.yieldNow();

      expect(reissued).toStrictEqual(["token-b", "token-b-2"]);
      expect(fixture.requested).toStrictEqual([
        { provider: "AnthropicClaudeCode", accountRowId: "claude-b" },
        { provider: "AnthropicClaudeCode", accountRowId: "claude-b" },
      ]);
    }).pipe(
      Effect.withRandom(UNJITTERED),
      Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
    );
  });

  it.scoped(
    "stays on the current account when the switched-to credential cannot be installed",
    () => {
      const fixture = credentialsFixture({ replies: [account("token-b")] });

      return Effect.gen(function* () {
        const current = yield* Ref.make(Redacted.make("token-a"));

        yield* writeBinding({ ...CLAUDE_BINDING, accountId: "claude-a" });

        const credential = yield* keepCredentialFresh({
          userId: "user-1",
          kind: "claudeCode",
          accountRowId: "claude-a",
          conversationId: CONVERSATION_ID,
          current,
          reissue: () => Effect.fail("broker rejected the rule"),
        });
        const exit = yield* credential
          .switchAccount("claude-b", () => Effect.void)
          .pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(yield* credential.currentAccount).toBe("claude-a");
        expect(Redacted.value(yield* Ref.get(current))).toBe("token-a");
        expect(yield* readBinding(CLAUDE_BINDING)).toStrictEqual(Option.some("claude-a"));
      }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
    },
  );

  it.scoped("points the switched credential at its account before a rotation can run", () => {
    const fixture = credentialsFixture({
      replies: [account("token-b", "chatgpt-b"), account("token-b-2", "chatgpt-b")],
    });

    return Effect.gen(function* () {
      const steps: Array<string> = [];
      const current = yield* Ref.make(Redacted.make("token-a"));
      const retargeting = yield* Deferred.make<void>();
      const release = yield* Deferred.make<void>();
      const rotated = yield* Deferred.make<void>();

      const credential = yield* keepCredentialFresh({
        userId: "user-1",
        kind: "codex",
        accountRowId: "codex-a",
        conversationId: CONVERSATION_ID,
        current,
        reissue: (next) =>
          Effect.sync(() => steps.push(`reissue ${Redacted.value(next)}`)).pipe(
            Effect.zipRight(
              Deferred.succeed(rotated, undefined).pipe(
                Effect.when(() => Redacted.value(next) === "token-b-2"),
              ),
            ),
            Effect.asVoid,
          ),
      });
      const switching = yield* credential
        .switchAccount("codex-b", (switched) =>
          Deferred.succeed(retargeting, undefined).pipe(
            Effect.zipRight(Deferred.await(release)),
            Effect.zipRight(
              Effect.sync(() =>
                steps.push(`retarget ${Option.getOrElse(switched.accountId, () => "none")}`),
              ),
            ),
          ),
        )
        .pipe(Effect.fork);

      yield* Deferred.await(retargeting);
      yield* TestClock.adjust(TICK);
      yield* Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

      expect(fixture.requested).toHaveLength(1);
      expect(steps).toStrictEqual(["reissue token-b"]);

      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(switching);
      yield* Deferred.await(rotated);

      expect(steps).toStrictEqual(["reissue token-b", "retarget chatgpt-b", "reissue token-b-2"]);
    }).pipe(
      Effect.withRandom(UNJITTERED),
      Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
    );
  });

  it.scoped("fails the switch and leaves the binding alone when the retarget fails", () => {
    const fixture = credentialsFixture({ replies: [account("token-b", "chatgpt-b")] });

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-a"));

      yield* writeBinding({ ...CODEX_BINDING, accountId: "codex-a" });

      const credential = yield* keepCredentialFresh<string>({
        userId: "user-1",
        kind: "codex",
        accountRowId: "codex-a",
        conversationId: CONVERSATION_ID,
        current,
        reissue: () => Effect.void,
      });
      const exit = yield* credential
        .switchAccount("codex-b", () => Effect.fail("no rule carries the token"))
        .pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.fail("no rule carries the token"));
      expect(yield* readBinding(CODEX_BINDING)).toStrictEqual(Option.some("codex-a"));
    }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.scoped("marks the current account and clears the conversation's binding to it", () => {
    const fixture = credentialsFixture({ replies: [account("token-b")] });

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-a"));
      const credential = yield* keepCredentialFresh({
        userId: "user-1",
        kind: "claudeCode",
        accountRowId: "claude-a",
        conversationId: CONVERSATION_ID,
        current,
        reissue: () => Effect.void,
      });

      yield* credential.switchAccount("claude-b", () => Effect.void);
      yield* credential.markCurrent({
        modelId: "claude-opus-5-5",
        cause: usageLimitCause(Option.some(RESET_SECONDS)),
      });

      expect(fixture.limited).toStrictEqual([
        {
          owner: MEMBER,
          accountId: "claude-b",
          until: new Date(RESET_SECONDS * 1000),
          family: Option.none(),
        },
      ]);
      expect(yield* readBinding(CLAUDE_BINDING)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.live("reissues as soon as another process refreshes the account", () => {
    const fixture = credentialsFixture({ replies: [account("token-2")] });
    const reissued: Array<string> = [];

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-1"));

      yield* keepCredentialFresh({
        userId: "user-1",
        kind: "claudeCode",
        accountRowId: "claude-refreshed",
        conversationId: CONVERSATION_ID,
        current,
        reissue: (next) => Effect.sync(() => reissued.push(Redacted.value(next))),
      });

      yield* publishCredentialsRefreshed("claude-refreshed").pipe(
        Effect.zipRight(Ref.get(current)),
        Effect.filterOrFail((token) => Redacted.value(token) === "token-2"),
        Effect.retry(Schedule.spaced(Duration.millis(50))),
        Effect.timeout(Duration.seconds(5)),
      );

      expect(Redacted.value(yield* Ref.get(current))).toBe("token-2");
      expect(reissued).toStrictEqual(["token-2"]);
      expect(fixture.requested).toContainEqual({
        provider: "AnthropicClaudeCode",
        accountRowId: "claude-refreshed",
      });
    }).pipe(Effect.scoped, Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)));
  });

  it.scoped("keeps the current token when the reissue fails", () => {
    const fixture = credentialsFixture({ replies: [account("token-2")] });

    return Effect.gen(function* () {
      const current = yield* Ref.make(Redacted.make("token-1"));

      yield* keepCredentialFresh({
        userId: "user-1",
        kind: "codex",
        accountRowId: "codex-b",
        conversationId: CONVERSATION_ID,
        current,
        reissue: () => Effect.fail("broker rejected the rule"),
      });

      yield* TestClock.adjust(TICK);
      yield* Effect.yieldNow();

      expect(fixture.requested).toHaveLength(1);
      expect(Redacted.value(yield* Ref.get(current))).toBe("token-1");
    }).pipe(
      Effect.withRandom(UNJITTERED),
      Effect.provide(Layer.merge(fixture.layer, RedisTestLayer)),
    );
  });
});

describe("markHarnessAccount", () => {
  const mark = (cause: Parameters<typeof markHarnessAccount>[0]["cause"]) =>
    markHarnessAccount({
      userId: "user-1",
      kind: "claudeCode",
      accountRowId: "claude-b",
      modelId: "claude-opus-5-5",
      cause,
    });

  it.effect("marks the turn's account limited when the plan limit is reached", () => {
    const fixture = credentialsFixture({ replies: [] });

    return Effect.gen(function* () {
      yield* mark(
        new AIProviderUsageLimitReachedCause({
          provider: "AnthropicClaudeCode",
          window: "unknown",
          scope: "account",
          planType: Option.none(),
          resetsAt: Option.none(),
          promoMessage: Option.none(),
          accountsExhausted: Option.none(),
          originalError: Option.none(),
          message: "limit",
        }),
      );

      expect(fixture.limited).toHaveLength(1);
      expect(fixture.limited[0]).toMatchObject({
        owner: MEMBER,
        accountId: "claude-b",
        family: Option.none(),
      });
      expect(fixture.revoked).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("keeps the real reset a signal already marked instead of the short fallback", () => {
    const fixture = credentialsFixture({
      accounts: [
        modelAccount("claude-b", "AnthropicClaudeCode", {
          limitedUntil: Option.some(new Date(RESET_SECONDS * 1000)),
        }),
      ],
      replies: [],
    });

    return Effect.gen(function* () {
      yield* mark(usageLimitCause(Option.none()));

      expect(fixture.limited).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("marks the turn's account revoked when its login is rejected for good", () => {
    const fixture = credentialsFixture({ replies: [] });

    return Effect.gen(function* () {
      yield* mark(
        new AIProviderCredentialsRejectedCause({
          provider: "AnthropicClaudeCode",
          status: Option.some(401),
          revoked: true,
          originalError: Option.none(),
          message: "revoked",
        }),
      );

      expect(fixture.revoked).toStrictEqual([{ owner: MEMBER, accountId: "claude-b" }]);
      expect(fixture.limited).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves the account alone when the provider is only overloaded", () => {
    const fixture = credentialsFixture({ replies: [] });

    return Effect.gen(function* () {
      yield* mark(
        new AIProviderOverloadedCause({
          provider: "AnthropicClaudeCode",
          status: Option.some(529),
          retryAfterMillis: Option.none(),
          originalError: Option.none(),
          message: "overloaded",
        }),
      );

      expect(fixture.limited).toHaveLength(0);
      expect(fixture.revoked).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });
});
