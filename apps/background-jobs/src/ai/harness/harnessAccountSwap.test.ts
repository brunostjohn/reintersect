import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { AIProviderCause } from "@reintersect/effect/errors";
import type { UIMessageStreamWriter } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import type { ScheduleAgentTurnResumeOptions } from "#services/agentTurnResumeScheduling";
import type { HarnessCredentialHandle, HarnessTurn } from "./types";
import { createCredentialRequestTransformation } from "@ai-sdk/harness/utils";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { classifyHarnessFailure } from "@reintersect/effect/ai/harness";
import {
  AIProviderCredentialsRejectedCause,
  AIProviderUsageLimitReachedCause,
  AiGenerationError,
} from "@reintersect/effect/errors";
import { UserModelCredentialsProvider } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  Array,
  Chunk,
  Duration,
  Effect,
  Exit,
  Layer,
  Option,
  Predicate,
  Redacted,
  Ref,
  Stream,
} from "effect";
import { AgentTurnResumeScheduling } from "#services/agentTurnResumeScheduling";
import { makeHarnessAccountSwap } from "./harnessAccountSwap";

type CredentialsService = typeof UserModelCredentialsProvider.Service;
type ModelAccount = Effect.Effect.Success<ReturnType<CredentialsService["listAccounts"]>>[number];
type MarkLimitedOptions = Parameters<CredentialsService["markLimited"]>[0];
type HarnessKind = "claudeCode" | "codex";

const CONVERSATION_ID = "conversation-1";
const STREAM_ID = "stream-1";
const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CODEX_URL = "https://chatgpt.com/backend-api/codex";
const CODEX_PLACEHOLDER = "aisdkhc_codex_placeholder";

const hours = (count: number) => new Date(Duration.toMillis(Duration.hours(count)));

const PROVIDERS = {
  claudeCode: "AnthropicClaudeCode",
  codex: "OpenAICodex",
} as const;

const modelAccount = (id: string, overrides?: Partial<ModelAccount>): ModelAccount => ({
  id,
  provider: "AnthropicClaudeCode",
  createdAt: new Date(0),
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

const weeklyAt = (usedPercent: number) =>
  Option.some({ usedPercent, resetsAt: Option.some(hours(24 * 6)) });

const usageLimit = (provider: "AnthropicClaudeCode" | "OpenAICodex" = "AnthropicClaudeCode") =>
  new AIProviderUsageLimitReachedCause({
    provider,
    window: "unknown",
    scope: "account",
    planType: Option.none(),
    resetsAt: Option.none(),
    promoMessage: Option.none(),
    accountsExhausted: Option.none(),
    originalError: Option.none(),
    message: "The harness reported the plan usage limit as reached",
  });

const revokedLogin = new AIProviderCredentialsRejectedCause({
  provider: "AnthropicClaudeCode",
  status: Option.none(),
  revoked: true,
  originalError: Option.none(),
  message: "The harness reported the stored credentials as rejected",
});

const claudeEvent = (info: Record<string, unknown>) => ({
  type: "rate_limit_event",
  rate_limit_info: info,
});

const failing = (cause: AIProviderCause) =>
  Stream.concat(Stream.make("before"), Stream.fail(new AiGenerationError({ cause })));

const failingWake = Stream.concat(
  Stream.make("before"),
  Stream.fail(
    new AiGenerationError({
      cause: classifyHarnessFailure({
        error: "The request was rejected.",
        provider: "AnthropicClaudeCode",
      }),
    }),
  ),
);

const rejectedAt = (resetsAt: number) =>
  claudeEvent({ status: "rejected", rateLimitType: "five_hour", resetsAt });

const codexRule = (token: string) =>
  createCredentialRequestTransformation({
    matchUrl: CODEX_URL,
    matchHeaders: { Authorization: `Bearer ${CODEX_PLACEHOLDER}` },
    transformHeaders: { Authorization: `Bearer ${token}` },
  });

interface SwapFixtureOptions {
  readonly accounts: ReadonlyArray<ModelAccount>;
  readonly kind?: HarnessKind;
  readonly modelId?: string;
  readonly chatgptAccounts?: Readonly<Record<string, string>>;
  readonly refusedRuleTokens?: ReadonlyArray<string>;
}

interface SwitchedCredentials {
  readonly accountRowId: string;
  readonly accessToken: Redacted.Redacted<string>;
  readonly accountId: Option.Option<string>;
}

const swapFixture = ({
  accounts,
  kind = "claudeCode",
  modelId = "claude-opus-5-5",
  chatgptAccounts = {},
  refusedRuleTokens = [],
}: SwapFixtureOptions) => {
  const written: Array<unknown> = [];
  const switched: Array<string> = [];
  const marked: Array<AIProviderCause> = [];
  const limited: Array<MarkLimitedOptions> = [];
  const resumes: Array<ScheduleAgentTurnResumeOptions> = [];
  const rules = { installed: Array.empty<HarnessV1RequestTransformation>() };
  const next = { calls: 0 };

  const layer = Layer.mergeAll(
    Layer.succeed(UserModelCredentialsProvider, {
      listAccounts: () => Effect.succeed(accounts),
      recordUsage: () => Effect.void,
      markLimited: (options: MarkLimitedOptions) => Effect.sync(() => limited.push(options)),
      markRevoked: () => Effect.void,
    } as never),
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: {
        findFirst: ({ where }: { readonly where: { readonly id: string } }) =>
          Effect.succeed({
            accountEmail: `${where.id}@example.com`,
            organizationName: null,
            planName: "Max 20x",
          }),
      },
    } as never),
    Layer.succeed(AgentTurnResumeScheduling, {
      scheduleResume: (options: ScheduleAgentTurnResumeOptions) =>
        Effect.sync(() => resumes.push(options)),
    }),
    AnalyticsTestLayer,
  );

  const harnessSandbox = {
    installedTransformations: Effect.sync(() => rules.installed),
    withdrawRequestTransformations: (
      predicate: Predicate.Predicate<HarnessV1RequestTransformation>,
    ) =>
      Effect.sync(() => {
        rules.installed = Array.filter(rules.installed, Predicate.not(predicate));
      }),
    session: {
      addRequestTransformations: (incoming: ReadonlyArray<HarnessV1RequestTransformation>) => {
        const refused = Array.some(incoming, ({ transform }) =>
          Array.some(refusedRuleTokens, (token) =>
            Object.values(transform.headers).some((value) => value.includes(token)),
          ),
        );

        if (refused) return Promise.reject(new Error("The sandbox refused the rule"));

        rules.installed = [...rules.installed, ...incoming];

        return Promise.resolve();
      },
    },
  };

  const make = Effect.gen(function* () {
    const current = yield* Ref.make(accounts[0].id);
    const credential = {
      currentAccount: Ref.get(current),
      switchAccount: (
        accountRowId: string,
        retarget: (credentials: SwitchedCredentials) => Effect.Effect<void, unknown>,
      ) => {
        const credentials: SwitchedCredentials = {
          accountRowId,
          accessToken: Redacted.make(`token-${accountRowId}`),
          accountId: Option.fromNullable(chatgptAccounts[accountRowId]),
        };

        return Effect.sync(() => {
          switched.push(accountRowId);
          rules.installed = [codexRule(`token-${accountRowId}`)];
        }).pipe(
          Effect.zipRight(Ref.set(current, accountRowId)),
          Effect.zipRight(retarget(credentials)),
          Effect.as(credentials),
        );
      },
      markCurrent: ({ cause }: { readonly cause: AIProviderCause }) =>
        Effect.sync(() => marked.push(cause)),
    } as unknown as HarnessCredentialHandle;

    return yield* makeHarnessAccountSwap({
      turn: {
        provider: PROVIDERS[kind],
        accountRowId: Option.some(accounts[0].id),
        harnessSandbox,
        credential,
      } as unknown as HarnessTurn,
      kind,
      user: USER,
      conversationId: CONVERSATION_ID,
      streamId: STREAM_ID,
      modelId,
      writer: {
        write: (chunk: unknown) => written.push(chunk),
      } as unknown as UIMessageStreamWriter<AgentUIMessage>,
      replyMessageId: yield* Ref.make("reply-1"),
      priorFailure: Option.none(),
    });
  });

  const continued = (cause: AIProviderCause, after: Stream.Stream<string, AiGenerationError>) =>
    Effect.flatMap(make, (swap) =>
      Stream.runCollect(
        swap.continueAcross(
          failing(cause),
          Effect.sync(() => {
            next.calls += 1;

            return after;
          }),
        ),
      ).pipe(Effect.map(Chunk.toReadonlyArray)),
    );

  return { written, switched, marked, limited, resumes, rules, next, layer, make, continued };
};

const switchEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured.filter(({ event }) => event === "agent_account_switched");
});

describe("makeHarnessAccountSwap", () => {
  it.effect("swaps on a limited signal mid-turn and continues once, with a note", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(
        claudeEvent({ status: "rejected", rateLimitType: "five_hour", resetsAt: 7200 }),
      );
      yield* swap.observe(
        claudeEvent({ status: "rejected", rateLimitType: "five_hour", resetsAt: 7200 }),
      );

      const chunks = yield* Stream.runCollect(
        swap.continueAcross(
          failing(usageLimit()),
          Effect.sync(() => {
            fixture.next.calls += 1;

            return Stream.make("after");
          }),
        ),
      );

      expect(Chunk.toReadonlyArray(chunks)).toStrictEqual(["before", "after"]);
      expect(fixture.next.calls).toBe(1);
      expect(fixture.switched).toStrictEqual(["claude-b"]);
      expect(fixture.marked).toStrictEqual([]);
      expect(fixture.limited).toMatchObject([{ accountId: "claude-a" }]);
      expect(fixture.written).toMatchObject([
        {
          type: "data-agentError",
          id: "agent-error-account-1",
          data: {
            kind: "account-switched",
            phase: "recovered",
            title: expect.stringContaining("claude-b@example.com"),
          },
        },
      ]);
      expect(yield* switchEvents).toMatchObject([
        {
          distinctId: USER.userId,
          properties: {
            conversation_id: CONVERSATION_ID,
            agent_kind: "claudeCode",
            reason: "limit",
            scope: "account",
            attempt: 1,
            accounts_available: 1,
            from_account_id: "claude-a",
            to_account_id: "claude-b",
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("leaves an Opus turn on its account when a subagent hits the Sonnet limit", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(
        claudeEvent({ status: "rejected", rateLimitType: "seven_day_sonnet", resetsAt: 7200 }),
      );

      expect(fixture.switched).toStrictEqual([]);
      expect(fixture.written).toStrictEqual([]);
      expect(fixture.limited).toMatchObject([
        { accountId: "claude-a", family: Option.some("sonnet") },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("marks the account, swaps and continues when the turn ends on a usage limit", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });
    const cause = usageLimit();

    return Effect.gen(function* () {
      const chunks = yield* fixture.continued(cause, Stream.make("after"));

      expect(chunks).toStrictEqual(["before", "after"]);
      expect(fixture.marked).toStrictEqual([cause]);
      expect(fixture.switched).toStrictEqual(["claude-b"]);
      expect(fixture.written).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("swaps when the login is revoked and reports it as revoked", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });

    return Effect.gen(function* () {
      const chunks = yield* fixture.continued(revokedLogin, Stream.make("after"));

      expect(chunks).toStrictEqual(["before", "after"]);
      expect(fixture.marked).toStrictEqual([revokedLogin]);
      expect(fixture.written).toMatchObject([{ data: { kind: "account-switched" } }]);
      expect(yield* switchEvents).toMatchObject([{ properties: { reason: "revoked" } }]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("switches early only to an account with more headroom, once per account", () => {
    const roomy = swapFixture({
      accounts: [
        modelAccount("claude-a", { weekly: weeklyAt(80) }),
        modelAccount("claude-b", { weekly: weeklyAt(40) }),
      ],
    });
    const tight = swapFixture({
      accounts: [
        modelAccount("claude-a", { weekly: weeklyAt(80) }),
        modelAccount("claude-b", { weekly: weeklyAt(90) }),
      ],
    });
    const warning = claudeEvent({
      status: "allowed_warning",
      rateLimitType: "seven_day",
      utilization: 0.8,
      resetsAt: 518_400,
    });

    return Effect.gen(function* () {
      const swapsToRoom = yield* roomy.make.pipe(Effect.provide(roomy.layer));
      const staysTight = yield* tight.make.pipe(Effect.provide(tight.layer));

      yield* swapsToRoom.observe(warning).pipe(Effect.provide(roomy.layer));
      yield* swapsToRoom.observe(warning).pipe(Effect.provide(roomy.layer));
      yield* staysTight.observe(warning).pipe(Effect.provide(tight.layer));

      expect(roomy.switched).toStrictEqual(["claude-b"]);
      expect(roomy.written).toMatchObject([{ id: "agent-error-account-1" }]);
      expect(tight.switched).toStrictEqual([]);
      expect(tight.written).toStrictEqual([]);
    });
  });

  it.effect("tries each connected account at most once", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b"), modelAccount("claude-c")],
    });

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(fixture.continued(usageLimit(), failing(usageLimit())));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(fixture.next.calls).toBe(2);
      expect(fixture.switched).toStrictEqual(["claude-b", "claude-c"]);
      expect(fixture.marked).toHaveLength(3);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("schedules a resume at the earliest reset when every account is limited", () => {
    const fixture = swapFixture({
      accounts: [
        modelAccount("claude-a", { limitedUntil: Option.some(hours(2)) }),
        modelAccount("claude-b", { limitedUntil: Option.some(hours(3)) }),
      ],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;
      const error = yield* Stream.runDrain(
        swap.continueAcross(failing(usageLimit()), Effect.succeed(Stream.make("after"))),
      ).pipe(Effect.flip);

      expect(error.cause).toMatchObject({
        _tag: "AIProviderUsageLimitReachedCause",
        accountsExhausted: Option.some(2),
        resetsAt: Option.some(7200),
      });
      expect(fixture.resumes).toStrictEqual([
        {
          conversationId: CONVERSATION_ID,
          memberId: USER.memberId,
          assistantMessageId: "reply-1",
          failedStreamId: STREAM_ID,
          resumeAt: hours(2).getTime() + Duration.toMillis(Duration.minutes(1)),
        },
      ]);

      yield* swap.settle({ _tag: "failed", attempt: 1, providerCause: Option.some(usageLimit()) });

      const posthog = yield* PosthogTest;
      const scheduled = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "agent_turn_resume_scheduled",
      );

      expect(fixture.marked).toHaveLength(1);
      expect(fixture.written).toMatchObject([
        {
          id: "agent-error",
          data: {
            kind: "provider-usage-limit",
            phase: "failed",
            resetsAt: 7200,
            nextAttemptAt: hours(2).getTime() + Duration.toMillis(Duration.minutes(1)),
          },
        },
      ]);
      expect(scheduled).toMatchObject([
        {
          properties: {
            conversation_id: CONVERSATION_ID,
            agent_kind: "claudeCode",
            resets_in_ms: hours(2).getTime(),
            requested_by: "automatic",
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("ends with the reset on the card when every account resets after five hours", () => {
    const fixture = swapFixture({
      accounts: [
        modelAccount("claude-a", { limitedUntil: Option.some(hours(48)) }),
        modelAccount("claude-b", { limitedUntil: Option.some(hours(72)) }),
      ],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;
      const error = yield* Stream.runDrain(
        swap.continueAcross(failing(usageLimit()), Effect.succeed(Stream.make("after"))),
      ).pipe(Effect.flip);

      yield* swap.settle({ _tag: "failed", attempt: 1, providerCause: Option.some(usageLimit()) });

      expect(error.cause).toMatchObject({
        accountsExhausted: Option.some(2),
        resetsAt: Option.some(hours(48).getTime() / 1000),
      });
      expect(fixture.resumes).toStrictEqual([]);
      expect(fixture.written).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("points Codex at the switched ChatGPT account", () => {
    const fixture = swapFixture({
      kind: "codex",
      modelId: "gpt-5.6-sol",
      accounts: [
        modelAccount("codex-a", { provider: "OpenAICodex" }),
        modelAccount("codex-b", { provider: "OpenAICodex" }),
      ],
      chatgptAccounts: { "codex-b": "chatgpt-b" },
    });

    return Effect.gen(function* () {
      const chunks = yield* fixture.continued(usageLimit("OpenAICodex"), Stream.make("after"));

      expect(chunks).toStrictEqual(["before", "after"]);
      expect(fixture.rules.installed.map(({ transform }) => transform.headers)).toStrictEqual([
        { Authorization: "Bearer token-codex-b", "ChatGPT-Account-ID": "chatgpt-b" },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("continues on the next account when a limit stops a monitor wake", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(rejectedAt(7200));

      expect(fixture.switched).toStrictEqual(["claude-b"]);
      expect(fixture.written).toStrictEqual([]);

      const chunks = yield* Stream.runCollect(
        swap.continueAcross(
          failingWake,
          Effect.sync(() => {
            fixture.next.calls += 1;

            return Stream.make("after");
          }),
        ),
      );

      expect(Chunk.toReadonlyArray(chunks)).toStrictEqual(["before", "after"]);
      expect(fixture.next.calls).toBe(1);
      expect(fixture.written).toMatchObject([
        { id: "agent-error-account-1", data: { kind: "account-switched" } },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("never notes a switch when nothing continues after it", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b")],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(rejectedAt(7200));

      const chunks = yield* Stream.runCollect(
        swap.continueAcross(Stream.make("answer"), Effect.succeed(Stream.make("after"))),
      );

      yield* swap.settle({ _tag: "completed" });

      expect(Chunk.toReadonlyArray(chunks)).toStrictEqual(["answer"]);
      expect(fixture.switched).toStrictEqual(["claude-b"]);
      expect(fixture.written).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("ends a wake limit on the only account with the card and a scheduled resume", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a", { limitedUntil: Option.some(hours(2)) })],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(rejectedAt(7200));

      const error = yield* Stream.runDrain(
        swap.continueAcross(failingWake, Effect.succeed(Stream.make("after"))),
      ).pipe(Effect.flip);

      yield* swap.settle({ _tag: "failed", attempt: 1, providerCause: Option.none() });

      expect(error.cause).toMatchObject({ _tag: "AIProviderUsageLimitReachedCause" });
      expect(fixture.switched).toStrictEqual([]);
      expect(fixture.resumes).toMatchObject([
        { resumeAt: hours(2).getTime() + Duration.toMillis(Duration.minutes(1)) },
      ]);
      expect(fixture.written).toMatchObject([
        { id: "agent-error", data: { kind: "provider-usage-limit", phase: "failed" } },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("acts on the new account's limit inside the settle window but not the old echo", () => {
    const fixture = swapFixture({
      accounts: [modelAccount("claude-a"), modelAccount("claude-b"), modelAccount("claude-c")],
    });

    return Effect.gen(function* () {
      const swap = yield* fixture.make;

      yield* swap.observe(rejectedAt(7200));
      yield* swap.observe(rejectedAt(7200));

      expect(fixture.switched).toStrictEqual(["claude-b"]);
      expect(fixture.limited).toMatchObject([{ accountId: "claude-a" }]);

      yield* swap.observe(rejectedAt(9000));

      expect(fixture.switched).toStrictEqual(["claude-b", "claude-c"]);
      expect(fixture.limited).toMatchObject([{ accountId: "claude-a" }, { accountId: "claude-b" }]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("tries the next account when Codex cannot be pointed at a switched account", () => {
    const fixture = swapFixture({
      kind: "codex",
      modelId: "gpt-5.6-sol",
      accounts: [
        modelAccount("codex-a", { provider: "OpenAICodex" }),
        modelAccount("codex-b", { provider: "OpenAICodex" }),
        modelAccount("codex-c", { provider: "OpenAICodex" }),
      ],
      chatgptAccounts: { "codex-b": "chatgpt-b", "codex-c": "chatgpt-c" },
      refusedRuleTokens: ["token-codex-b"],
    });

    return Effect.gen(function* () {
      const chunks = yield* fixture.continued(usageLimit("OpenAICodex"), Stream.make("after"));

      expect(chunks).toStrictEqual(["before", "after"]);
      expect(fixture.switched).toStrictEqual(["codex-b", "codex-c"]);
      expect(fixture.rules.installed.map(({ transform }) => transform.headers)).toStrictEqual([
        { Authorization: "Bearer token-codex-c", "ChatGPT-Account-ID": "chatgpt-c" },
      ]);
      expect(fixture.written).toMatchObject([
        { id: "agent-error-account-1", data: { title: expect.stringContaining("codex-c") } },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("passes failures through untouched when the turn has no account handle", () =>
    Effect.gen(function* () {
      const swap = yield* makeHarnessAccountSwap({
        turn: { provider: "AnthropicClaudeCode", accountRowId: Option.none() } as never,
        kind: "claudeCode",
        user: USER,
        conversationId: CONVERSATION_ID,
        streamId: STREAM_ID,
        modelId: "claude-opus-5-5",
        writer: { write: () => undefined } as never,
        replyMessageId: yield* Ref.make("reply-1"),
        priorFailure: Option.none(),
      });
      const cause = usageLimit();
      const error = yield* Stream.runDrain(
        swap.continueAcross(failing(cause), Effect.succeed(Stream.make("after"))),
      ).pipe(Effect.flip);

      expect(error.cause).toBe(cause);
    }).pipe(Effect.provide(swapFixture({ accounts: [modelAccount("claude-a")] }).layer)),
  );
});
