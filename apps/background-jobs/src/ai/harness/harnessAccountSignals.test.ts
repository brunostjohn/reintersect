import type { ObserveHarnessAccountSignalOptions } from "./harnessAccountSignals";
import { describe, expect, it } from "@effect/vitest";
import {
  CredentialOwner,
  readBinding,
  UserModelCredentialsProvider,
  writeBinding,
} from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Effect, Layer, Option, Schema } from "effect";
import { HarnessAccountDecision } from "./harnessAccountSignalReading";
import { HarnessAccountSignal } from "./harnessAccountSignalSchemas";
import { observeHarnessAccountSignal } from "./harnessAccountSignals";

type CredentialsService = typeof UserModelCredentialsProvider.Service;
type RecordUsageOptions = Parameters<CredentialsService["recordUsage"]>[0];
type MarkLimitedOptions = Parameters<CredentialsService["markLimited"]>[0];

const CONVERSATION_ID = "conversation-1";
const SESSION_RESET = 1_791_312_600;
const WEEKLY_RESET = 1_791_367_200;

const MEMBER = CredentialOwner.User({ userId: "user-1" });

const CLAUDE_BINDING = {
  owner: MEMBER,
  provider: "AnthropicClaudeCode",
  affinityKey: CONVERSATION_ID,
} as const;

const at = (seconds: number) => new Date(seconds * 1000);

const signalsFixture = () => {
  const recorded: Array<RecordUsageOptions> = [];
  const limited: Array<MarkLimitedOptions> = [];
  const credentials = Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: () => Effect.succeed([]),
    recordUsage: (options: RecordUsageOptions) => Effect.sync(() => recorded.push(options)),
    markLimited: (options: MarkLimitedOptions) => Effect.sync(() => limited.push(options)),
  } as never);

  return { recorded, limited, layer: Layer.merge(credentials, RedisTestLayer) };
};

const observe = (raw: unknown, overrides?: Partial<ObserveHarnessAccountSignalOptions>) =>
  observeHarnessAccountSignal({
    userId: "user-1",
    kind: "claudeCode",
    accountRowId: "claude-a",
    conversationId: CONVERSATION_ID,
    modelId: "claude-opus-5-5",
    raw,
    ...overrides,
  });

const observeCodex = (raw: unknown) =>
  observe(raw, { kind: "codex", accountRowId: "codex-a", modelId: "gpt-5.6-sol" });

const claudeEvent = (info: Record<string, unknown>) => ({
  type: "rate_limit_event",
  rate_limit_info: info,
  uuid: "7c176322-b1f0-41ab-ac07-d67618c3dbfc",
  session_id: "401076df-5c3e-4889-9173-ce88c81d86d1",
});

const unifiedWindows = (fiveHour: number, sevenDay: number) => ({
  five_hour: { utilization: fiveHour, resetsAt: SESSION_RESET },
  seven_day: { utilization: sevenDay, resetsAt: WEEKLY_RESET },
});

const LIVE_WARNING = claudeEvent({
  status: "allowed_warning",
  resetsAt: WEEKLY_RESET,
  rateLimitType: "seven_day",
  utilization: 0.78,
  isUsingOverage: false,
  surpassedThreshold: 0.75,
  unifiedWindows: unifiedWindows(0.55, 0.78),
});

const codexWindow = (usedPercent: number, windowMinutes: number, resetsAt: number) => ({
  usedPercent,
  windowMinutes,
  resetsAt,
});

const codexRateLimits = (primaryUsed: number, secondaryUsed: number, limitId = "codex") => {
  const primary = codexWindow(primaryUsed, 300, SESSION_RESET);
  const secondary = codexWindow(secondaryUsed, 10_080, WEEKLY_RESET);

  return {
    type: "reintersect_codex_rate_limits",
    limitId,
    planType: "plus",
    rateLimitReachedType: null,
    hasCredits: false,
    primary,
    secondary,
    session: primary,
    weekly: secondary,
  };
};

describe("HarnessAccountSignal", () => {
  const decode = Schema.decodeUnknownOption(HarnessAccountSignal);

  it("decodes each raw rate-limit shape the bridges forward", () => {
    const limit = {
      type: "reintersect_codex_limit",
      kind: "usage_limit",
      willRetry: false,
      resetsAt: WEEKLY_RESET,
      windowMinutes: 10_080,
      usedPercent: 100,
      planType: "plus",
      limitId: "codex",
    };

    expect(Option.map(decode(LIVE_WARNING), ({ _tag }) => _tag)).toStrictEqual(
      Option.some("ClaudeRateLimit"),
    );
    expect(Option.map(decode(codexRateLimits(40, 60)), ({ _tag }) => _tag)).toStrictEqual(
      Option.some("CodexRateLimits"),
    );
    expect(Option.map(decode(limit), ({ _tag }) => _tag)).toStrictEqual(Option.some("CodexLimit"));
  });

  it("reads null Codex windows as absent and ignores other raw events", () => {
    const sparse = {
      ...codexRateLimits(40, 60),
      limitId: null,
      secondary: null,
      weekly: null,
      hasCredits: null,
    };

    expect(Option.isSome(decode(sparse))).toBe(true);
    expect(decode({ type: "system", subtype: "task_started", task_id: "task-1" })).toStrictEqual(
      Option.none(),
    );
    expect(decode(claudeEvent({ status: "unheard_of" }))).toStrictEqual(Option.none());
  });
});

describe("observeHarnessAccountSignal for Claude", () => {
  it.effect("switches early on a warning and records both windows", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observe(LIVE_WARNING);

      expect(decision).toStrictEqual(HarnessAccountDecision.SwitchEarly());
      expect(fixture.recorded).toStrictEqual([
        {
          owner: MEMBER,
          accountId: "claude-a",
          usage: {
            session: Option.some({ usedPercent: 55, resetsAt: Option.some(at(SESSION_RESET)) }),
            weekly: Option.some({ usedPercent: 78, resetsAt: Option.some(at(WEEKLY_RESET)) }),
            scoped: [],
            usingExtraUsage: false,
            planType: Option.none(),
          },
          clearsLimit: true,
          throttled: true,
        },
      ]);
      expect(fixture.limited).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("switches early at 95% of an account window and continues below it", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const nearly = yield* observe(
        claudeEvent({ status: "allowed", unifiedWindows: unifiedWindows(0.95, 0.4) }),
      );
      const plenty = yield* observe(
        claudeEvent({ status: "allowed", unifiedWindows: unifiedWindows(0.3, 0.4) }),
      );

      expect(nearly).toStrictEqual(HarnessAccountDecision.SwitchEarly());
      expect(plenty).toStrictEqual(HarnessAccountDecision.Continue());
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("limits the account until the real reset and clears its binding", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      yield* writeBinding({ ...CLAUDE_BINDING, accountId: "claude-a" });

      const decision = yield* observe(
        claudeEvent({
          status: "rejected",
          resetsAt: SESSION_RESET,
          rateLimitType: "five_hour",
          utilization: 1,
          overageStatus: "rejected",
          isUsingOverage: false,
          unifiedWindows: unifiedWindows(1, 0.6),
        }),
      );

      expect(decision).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: "account",
          resetsAt: Option.some(at(SESSION_RESET)),
        }),
      );
      expect(fixture.limited).toStrictEqual([
        {
          owner: MEMBER,
          accountId: "claude-a",
          until: at(SESSION_RESET),
          family: Option.none(),
        },
      ]);
      expect(fixture.recorded).toMatchObject([{ clearsLimit: false, throttled: false }]);
      expect(yield* readBinding(CLAUDE_BINDING)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("limits a full account until its last full window resets, even when allowed", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observe(
        claudeEvent({ status: "allowed_warning", unifiedWindows: unifiedWindows(1, 1) }),
      );

      expect(decision).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: "account",
          resetsAt: Option.some(at(WEEKLY_RESET)),
        }),
      );
      expect(fixture.limited).toMatchObject([{ until: at(WEEKLY_RESET), family: Option.none() }]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("limits only the model family for a model-scoped weekly window", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const fable = yield* observe(
        claudeEvent({
          status: "rejected",
          resetsAt: WEEKLY_RESET,
          rateLimitType: "seven_day_overage_included",
          utilization: 1,
          unifiedWindows: {
            ...unifiedWindows(0.36, 0.88),
            seven_day_overage_included: { utilization: 1, resetsAt: WEEKLY_RESET },
          },
        }),
        { modelId: "claude-fable-5-1" },
      );
      const opus = yield* observe(
        claudeEvent({
          status: "rejected",
          resetsAt: WEEKLY_RESET,
          rateLimitType: "seven_day_opus",
          utilization: 1,
        }),
      );

      expect(fable).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: { modelFamily: "fable" },
          resetsAt: Option.some(at(WEEKLY_RESET)),
        }),
      );
      expect(opus).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: { modelFamily: "opus" },
          resetsAt: Option.some(at(WEEKLY_RESET)),
        }),
      );
      expect(fixture.limited).toMatchObject([
        { accountId: "claude-a", until: at(WEEKLY_RESET), family: Option.some("fable") },
        { accountId: "claude-a", until: at(WEEKLY_RESET), family: Option.some("opus") },
      ]);
      expect(fixture.recorded).toMatchObject([
        {
          usage: {
            weekly: Option.some({ usedPercent: 88, resetsAt: Option.some(at(WEEKLY_RESET)) }),
            scoped: [
              {
                family: "fable",
                label: "Fable",
                usedPercent: 100,
                resetsAt: Option.some(at(WEEKLY_RESET)),
              },
            ],
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("switches early instead of limiting while paid overage covers the limit", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observe(
        claudeEvent({
          status: "rejected",
          resetsAt: SESSION_RESET,
          rateLimitType: "five_hour",
          overageStatus: "allowed",
          isUsingOverage: true,
          unifiedWindows: unifiedWindows(1, 0.5),
        }),
      );

      expect(decision).toStrictEqual(HarnessAccountDecision.SwitchEarly());
      expect(fixture.limited).toStrictEqual([]);
      expect(fixture.recorded).toMatchObject([
        { usage: { usingExtraUsage: true }, clearsLimit: false },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("continues without recording anything for an unrelated raw event", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observe({ type: "stream_event", event: { type: "message_stop" } });

      expect(decision).toStrictEqual(HarnessAccountDecision.Continue());
      expect(fixture.recorded).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("observeHarnessAccountSignal for Codex", () => {
  it.effect("limits the account until the exhausted weekly window resets", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observeCodex(codexRateLimits(40, 100));

      expect(decision).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: "account",
          resetsAt: Option.some(at(WEEKLY_RESET)),
        }),
      );
      expect(fixture.limited).toStrictEqual([
        { owner: MEMBER, accountId: "codex-a", until: at(WEEKLY_RESET), family: Option.none() },
      ]);
      expect(fixture.recorded).toMatchObject([
        {
          accountId: "codex-a",
          usage: {
            session: Option.some({ usedPercent: 40, resetsAt: Option.some(at(SESSION_RESET)) }),
            weekly: Option.some({ usedPercent: 100, resetsAt: Option.some(at(WEEKLY_RESET)) }),
            planType: Option.some("plus"),
            usingExtraUsage: false,
          },
          clearsLimit: false,
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("switches early at 95% of the session window", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      expect(yield* observeCodex(codexRateLimits(96, 50))).toStrictEqual(
        HarnessAccountDecision.SwitchEarly(),
      );
      expect(yield* observeCodex(codexRateLimits(20, 50))).toStrictEqual(
        HarnessAccountDecision.Continue(),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("limits only the model bucket for a limit id other than codex", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const decision = yield* observeCodex(codexRateLimits(100, 20, "codex_bengalfox"));

      expect(decision).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: { modelFamily: "codex_bengalfox" },
          resetsAt: Option.some(at(SESSION_RESET)),
        }),
      );
      expect(fixture.limited).toMatchObject([{ family: Option.some("codex_bengalfox") }]);
      expect(fixture.recorded).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("limits on a usage-limit error and keeps going through a retried rate limit", () => {
    const fixture = signalsFixture();

    return Effect.gen(function* () {
      const usageLimit = yield* observeCodex({
        type: "reintersect_codex_limit",
        kind: "usage_limit",
        willRetry: false,
        resetsAt: WEEKLY_RESET,
        windowMinutes: 10_080,
        usedPercent: 100,
        limitId: "codex",
      });
      const retried = yield* observeCodex({
        type: "reintersect_codex_limit",
        kind: "rate_limit",
        willRetry: true,
      });

      expect(usageLimit).toStrictEqual(
        HarnessAccountDecision.Limited({
          scope: "account",
          resetsAt: Option.some(at(WEEKLY_RESET)),
        }),
      );
      expect(retried).toStrictEqual(HarnessAccountDecision.Continue());
      expect(fixture.limited).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });
});
