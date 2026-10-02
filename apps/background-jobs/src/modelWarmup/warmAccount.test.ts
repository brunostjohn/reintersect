import type { UsageSnapshot } from "@reintersect/effect/ai";
import type { ModelDetails } from "@reintersect/effect/schema";
import type {
  ModelWarmupOutcome,
  WarmupAccountState,
  WarmupFailureReason,
  WarmupSendOptions,
} from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
} from "@reintersect/effect/errors";
import {
  AnalyticsService,
  PosthogService,
  RedisClientService,
  UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import { Clock, Duration, Effect, Fiber, Layer, Option, Schema, TestClock } from "effect";
import { WarmupSender } from "./sender";
import { WarmupSendFailed } from "./types";
import { recordWarmupFailure, warmAccount } from "./warmAccount";

const NOW = Date.parse("2026-10-02T06:00:00.000Z");

const FIVE_HOURS = Duration.toMillis(Duration.hours(5));

const AUTH_ID = "auth-1";

const USER_ID = "user-1";

const DAY_LOCAL = "2026-10-02";

const PAYLOAD = { authId: AUTH_ID, userId: USER_ID, dayLocal: DAY_LOCAL, plannedAt: NOW };

const MODELS: ReadonlyArray<ModelDetails> = [
  {
    provider: "AnthropicClaudeCode",
    id: "claude-sonnet-5",
    displayName: "Sonnet 5",
    createdAt: "2026-06-01T00:00:00Z",
  },
  {
    provider: "AnthropicClaudeCode",
    id: "claude-haiku-5",
    displayName: "Haiku 5",
    createdAt: "2026-05-01T00:00:00Z",
  },
  {
    provider: "OpenAICodex",
    id: "gpt-5.6-mini",
    displayName: "GPT-5.6 mini",
    reasoningEfforts: ["low", "medium"],
  },
  {
    provider: "OpenAICodex",
    id: "gpt-5.6-sol",
    displayName: "GPT-5.6 Sol",
    reasoningEfforts: ["low", "medium", "high"],
    defaultReasoningEffort: "medium",
  },
];

interface AccountRow extends WarmupAccountState {
  readonly id: string;
  readonly userId: string;
  readonly warmupDayLocal: string | null;
  readonly warmupOutcome: ModelWarmupOutcome | null;
  readonly warmupAt: Date | null;
  readonly warmupResetsAt: Date | null;
}

interface ScheduleRow {
  readonly enabled: boolean;
  readonly providers: ReadonlyArray<ModelProvider>;
}

type SendScript =
  | { readonly _tag: "Sent"; readonly headers: (sentAt: number) => Record<string, string> }
  | { readonly _tag: "Failed"; readonly reason: WarmupFailureReason; readonly status?: number };

const accountRow = (overrides: Partial<AccountRow> = {}): AccountRow => ({
  id: AUTH_ID,
  userId: USER_ID,
  provider: ModelProvider.AnthropicClaudeCode,
  warmupDayLocal: null,
  warmupOutcome: null,
  warmupAt: null,
  warmupResetsAt: null,
  refreshFailedAt: null,
  usingExtraUsage: false,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usageObservedAt: null,
  limitedUntil: null,
  ...overrides,
});

interface CapturedEvent {
  readonly event: string;
  readonly properties?: Record<string, unknown>;
}

interface TestState {
  account: AccountRow | null;
  schedule: ScheduleRow | null;
  models: ReadonlyArray<ModelDetails>;
  listFailures: number;
  sends: Array<SendScript>;
  usage: Array<Option.Option<UsageSnapshot>>;
  posthogFails: boolean;
}

interface RecordedUsage {
  readonly throttled: boolean;
  readonly clearsLimit: boolean;
  readonly usage: UsageSnapshot;
}

interface TestStore {
  captured: Array<CapturedEvent>;
  listings: number;
  recordedUsage: Array<RecordedUsage>;
  sent: Array<WarmupSendOptions & { readonly sentAt: number }>;
  updates: Array<Record<string, unknown>>;
  usageReads: number;
}

const CLAUDE_SCHEDULE: ScheduleRow = {
  enabled: true,
  providers: [ModelProvider.AnthropicClaudeCode],
};

const CODEX_SCHEDULE: ScheduleRow = { enabled: true, providers: [ModelProvider.OpenAICodex] };

const SENT_WITHOUT_HEADERS: SendScript = { _tag: "Sent", headers: () => ({}) };

const LISTING_FAILED = new UserModelCredentialsAdapterError({
  cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
    originalError: Option.none(),
  }),
});

const state: TestState = {
  account: accountRow(),
  schedule: CLAUDE_SCHEDULE,
  models: MODELS,
  listFailures: 0,
  sends: [],
  usage: [],
  posthogFails: false,
};

const store: TestStore = {
  captured: [],
  listings: 0,
  recordedUsage: [],
  sent: [],
  updates: [],
  usageReads: 0,
};

const reset = (overrides: Partial<TestState> = {}) =>
  Effect.gen(function* () {
    Object.assign(state, {
      account: accountRow(),
      schedule: CLAUDE_SCHEDULE,
      models: MODELS,
      listFailures: 0,
      sends: [],
      usage: [],
      posthogFails: false,
      ...overrides,
    });
    Object.assign(store, {
      captured: [],
      listings: 0,
      recordedUsage: [],
      sent: [],
      updates: [],
      usageReads: 0,
    });
    yield* TestClock.setTime(NOW);
  });

const sentStarted = (sentAt: number) => ({
  "anthropic-ratelimit-unified-5h-utilization": "0.01",
  "anthropic-ratelimit-unified-5h-reset": String(Math.round((sentAt + FIVE_HOURS) / 1000)),
  "anthropic-ratelimit-unified-7d-utilization": "0.2",
});

const sendFailure = (reason: WarmupFailureReason, status?: number): SendScript => ({
  _tag: "Failed",
  reason,
  status,
});

const codexUsage = (session: Option.Option<{ usedPercent: number; resetsAt: number }>) =>
  Option.some<UsageSnapshot>({
    session: Option.map(session, ({ usedPercent, resetsAt }) => ({
      usedPercent,
      resetsAt: Option.some(new Date(resetsAt)),
    })),
    weekly: Option.some({ usedPercent: 10, resetsAt: Option.some(new Date(NOW + 9 * FIVE_HOURS)) }),
    scoped: [],
    usingExtraUsage: false,
    planType: Option.some("plus"),
  });

const PrismaTestLayer = Layer.succeed(PrismaService, {
  thirdPartyModelAuth: {
    findFirst: ({ where }: { readonly where: { readonly id: string; readonly userId: string } }) =>
      Effect.sync(() =>
        state.account?.id === where.id && state.account.userId === where.userId
          ? state.account
          : null,
      ),
    updateMany: (request: {
      readonly where: Record<string, unknown>;
      readonly data: Partial<AccountRow> & { readonly warmupDayLocal: string };
    }) =>
      Effect.sync(() => {
        const current = state.account;
        const open =
          current !== null &&
          (current.warmupDayLocal === null || current.warmupDayLocal < request.data.warmupDayLocal);

        if (!open) return { count: 0 };

        state.account = { ...current, ...request.data };
        store.updates.push(request);

        return { count: 1 };
      }),
  },
  modelLimitSchedule: {
    findUnique: () => Effect.sync(() => state.schedule),
  },
} as never);

const CredentialsTestLayer = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => Effect.succeed(Option.some({ id: AUTH_ID })),
  listModels: (provider: ModelProvider) =>
    Effect.suspend(() => {
      store.listings += 1;

      if (state.listFailures > 0) {
        state.listFailures -= 1;

        return Effect.fail(LISTING_FAILED);
      }

      return Effect.succeed(state.models.filter((model) => model.provider === provider));
    }),
  fetchAccountUsage: () =>
    Effect.sync(() => {
      store.usageReads += 1;

      return state.usage.shift() ?? Option.none();
    }),
  recordUsage: (options: RecordedUsage) =>
    Effect.sync(() => {
      store.recordedUsage.push(options);
    }),
} as never);

const RedisTestLayer = Layer.succeed(RedisClientService, {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(true),
} as never);

const SenderTestLayer = Layer.succeed(WarmupSender, {
  send: (options: WarmupSendOptions) =>
    Effect.gen(function* () {
      const sentAt = yield* Clock.currentTimeMillis;
      const script = state.sends.shift() ?? SENT_WITHOUT_HEADERS;

      store.sent.push({ ...options, sentAt });

      if (script._tag === "Failed") {
        return yield* new WarmupSendFailed({
          reason: script.reason,
          status: Option.fromNullable(script.status),
        });
      }

      return { sentAt, headers: new Headers(script.headers(sentAt)) };
    }),
});

class PosthogDown extends Schema.TaggedError<PosthogDown>()("PosthogDown", {}) {}

const PosthogTestLayer = Layer.succeed(PosthogService, {
  capture: (payload: CapturedEvent) =>
    state.posthogFails
      ? Effect.fail(new PosthogDown())
      : Effect.sync(() => {
          store.captured.push(payload);
        }),
} as never);

const testLayer = Layer.mergeAll(
  PrismaTestLayer,
  CredentialsTestLayer,
  RedisTestLayer,
  SenderTestLayer,
  AnalyticsService.Default.pipe(Layer.provide(PosthogTestLayer)),
);

const runWarmup = (payload = PAYLOAD) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.fork(warmAccount(payload));

    yield* TestClock.adjust(Duration.minutes(3));

    return yield* Fiber.join(fiber);
  });

const capturedOutcomes = () =>
  store.captured.map(({ event, properties }) => ({
    event,
    outcome: properties?.outcome,
    model_provider: properties?.model_provider,
    send_delay_seconds: properties?.send_delay_seconds,
  }));

describe("warmAccount", () => {
  it.effect("starts a Claude window and verifies it from the response headers", () =>
    Effect.gen(function* () {
      yield* reset({ sends: [{ _tag: "Sent", headers: sentStarted }] });

      yield* runWarmup();

      expect(store.sent).toStrictEqual([
        {
          userId: USER_ID,
          provider: ModelProvider.AnthropicClaudeCode,
          accountId: AUTH_ID,
          model: MODELS[1],
          reasoningEffort: undefined,
          sentAt: NOW,
        },
      ]);
      expect(state.account).toMatchObject({
        warmupDayLocal: DAY_LOCAL,
        warmupOutcome: "Started",
        warmupAt: new Date(NOW),
        warmupResetsAt: new Date(NOW + FIVE_HOURS),
      });
      expect(store.updates[0]).toMatchObject({
        where: {
          id: AUTH_ID,
          userId: USER_ID,
          OR: [{ warmupDayLocal: null }, { warmupDayLocal: { lt: DAY_LOCAL } }],
        },
      });
      expect(store.recordedUsage).toMatchObject([{ throttled: false, clearsLimit: true }]);
      expect(capturedOutcomes()).toStrictEqual([
        {
          event: "model_window_warmup_finished",
          outcome: "started",
          model_provider: ModelProvider.AnthropicClaudeCode,
          send_delay_seconds: 0,
        },
      ]);
      expect(store.captured[0]?.properties?.$insert_id).toBe(
        `model_window_warmup:${AUTH_ID}:${DAY_LOCAL}`,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a Claude account whose stored window is still open", () =>
    Effect.gen(function* () {
      const resetsAt = new Date(NOW + Duration.toMillis(Duration.hours(2)));

      yield* reset({ account: accountRow({ sessionResetsAt: resetsAt, sessionUsedPercent: 30 }) });

      yield* runWarmup();

      expect(store.sent).toStrictEqual([]);
      expect(store.usageReads).toBe(0);
      expect(state.account).toMatchObject({
        warmupOutcome: "AlreadyRunning",
        warmupResetsAt: resetsAt,
      });
      expect(capturedOutcomes().map(({ outcome }) => outcome)).toStrictEqual(["already_running"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks for a reconnect without sending when the refresh failed", () =>
    Effect.gen(function* () {
      yield* reset({ account: accountRow({ refreshFailedAt: new Date(NOW - 60_000) }) });

      yield* runWarmup();

      expect(store.sent).toStrictEqual([]);
      expect(state.account?.warmupOutcome).toBe("NeedsReconnect");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never sends into paid extra usage while the weekly limit is exhausted", () =>
    Effect.gen(function* () {
      yield* reset({
        account: accountRow({
          usingExtraUsage: true,
          weeklyUsedPercent: 100,
          weeklyResetsAt: new Date(NOW + 9 * FIVE_HOURS),
        }),
      });

      yield* runWarmup();

      expect(store.sent).toStrictEqual([]);
      expect(state.account?.warmupOutcome).toBe("Limited");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends past an extra usage flag left over from a reset limit", () =>
    Effect.gen(function* () {
      yield* reset({
        account: accountRow({
          usingExtraUsage: true,
          sessionUsedPercent: 100,
          sessionResetsAt: new Date(NOW - 60_000),
          weeklyUsedPercent: 64,
          weeklyResetsAt: new Date(NOW + 9 * FIVE_HOURS),
        }),
        sends: [{ _tag: "Sent", headers: sentStarted }],
      });

      yield* runWarmup();

      expect(store.sent).toHaveLength(1);
      expect(state.account?.warmupOutcome).toBe("Started");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a Codex plan the usage endpoint shows has no five-hour window", () =>
    Effect.gen(function* () {
      yield* reset({
        account: accountRow({ provider: ModelProvider.OpenAICodex }),
        schedule: CODEX_SCHEDULE,
        usage: [codexUsage(Option.none())],
      });

      yield* runWarmup();

      expect(store.usageReads).toBe(1);
      expect(store.sent).toStrictEqual([]);
      expect(store.recordedUsage).toMatchObject([{ throttled: false, clearsLimit: false }]);
      expect(store.recordedUsage[0]?.usage.session).toEqual(Option.none());
      expect(state.account?.warmupOutcome).toBe("NoSessionWindow");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("starts a Codex window once the usage endpoint registers the send", () =>
    Effect.gen(function* () {
      const resetsAt = NOW + FIVE_HOURS + 15_000;

      yield* reset({
        account: accountRow({ provider: ModelProvider.OpenAICodex }),
        schedule: CODEX_SCHEDULE,
        usage: [
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt })),
          codexUsage(Option.some({ usedPercent: 1, resetsAt })),
        ],
      });

      yield* runWarmup();

      expect(store.sent).toMatchObject([
        { provider: ModelProvider.OpenAICodex, model: MODELS[3], reasoningEffort: "low" },
      ]);
      expect(store.usageReads).toBe(3);
      expect(store.recordedUsage).toMatchObject([
        { throttled: false, clearsLimit: false },
        { throttled: false, clearsLimit: true },
      ]);
      expect(state.account).toMatchObject({
        warmupOutcome: "Started",
        warmupAt: new Date(NOW),
        warmupResetsAt: new Date(resetsAt),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a Codex warm-up unverified while the reset keeps rolling", () =>
    Effect.gen(function* () {
      yield* reset({
        account: accountRow({ provider: ModelProvider.OpenAICodex }),
        schedule: CODEX_SCHEDULE,
        usage: [
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS + 15_000 })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS + 35_000 })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS + 55_000 })),
        ],
      });

      yield* runWarmup();

      expect(store.sent).toHaveLength(1);
      expect(store.usageReads).toBe(4);
      expect(store.recordedUsage).toHaveLength(2);
      expect(state.account).toMatchObject({ warmupOutcome: "Unverified", warmupResetsAt: null });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records the last Codex read with a 5-hour window when the final read has none", () =>
    Effect.gen(function* () {
      const lastResetsAt = NOW + FIVE_HOURS + 35_000;

      yield* reset({
        account: accountRow({ provider: ModelProvider.OpenAICodex }),
        schedule: CODEX_SCHEDULE,
        usage: [
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt: NOW + FIVE_HOURS + 15_000 })),
          codexUsage(Option.some({ usedPercent: 0, resetsAt: lastResetsAt })),
          codexUsage(Option.none()),
        ],
      });

      yield* runWarmup();

      expect(store.usageReads).toBe(4);
      expect(store.recordedUsage).toMatchObject([{ clearsLimit: false }, { clearsLimit: true }]);
      expect(store.recordedUsage[1]?.usage.session).toEqual(
        Option.some({ usedPercent: 0, resetsAt: Option.some(new Date(lastResetsAt)) }),
      );
      expect(state.account).toMatchObject({ warmupOutcome: "Unverified", warmupResetsAt: null });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records a missed warm-up once the grace period has passed", () =>
    Effect.gen(function* () {
      yield* reset();
      yield* TestClock.setTime(NOW + Duration.toMillis(Duration.minutes(16)));

      yield* warmAccount(PAYLOAD);

      expect(store.sent).toStrictEqual([]);
      expect(state.account).toMatchObject({ warmupOutcome: "Missed", warmupAt: new Date(NOW) });
      expect(capturedOutcomes()).toMatchObject([{ outcome: "missed", send_delay_seconds: 960 }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing on a second run for the same day", () =>
    Effect.gen(function* () {
      yield* reset({ sends: [{ _tag: "Sent", headers: sentStarted }] });

      yield* runWarmup();
      yield* runWarmup();

      expect(store.sent).toHaveLength(1);
      expect(store.updates).toHaveLength(1);
      expect(store.captured).toHaveLength(1);
      expect(state.account?.warmupOutcome).toBe("Started");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing while the schedule is off, missing or leaves the provider out", () =>
    Effect.gen(function* () {
      const schedules: ReadonlyArray<ScheduleRow | null> = [
        { ...CLAUDE_SCHEDULE, enabled: false },
        CODEX_SCHEDULE,
        null,
      ];

      const runs = yield* Effect.forEach(schedules, (schedule) =>
        Effect.gen(function* () {
          yield* reset({ schedule });
          yield* runWarmup();

          return {
            sent: store.sent.length,
            updates: store.updates.length,
            captured: store.captured.length,
          };
        }),
      );

      expect(runs).toStrictEqual([
        { sent: 0, updates: 0, captured: 0 },
        { sent: 0, updates: 0, captured: 0 },
        { sent: 0, updates: 0, captured: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries a transient send failure and then starts the window", () =>
    Effect.gen(function* () {
      yield* reset({
        sends: [sendFailure("overloaded", 529), { _tag: "Sent", headers: sentStarted }],
      });

      yield* runWarmup();

      expect(store.sent).toHaveLength(2);
      expect(store.sent[1]?.sentAt).toBeGreaterThan(NOW);
      expect(state.account?.warmupOutcome).toBe("Started");
      expect(store.captured).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives up after three retries of a transient failure", () =>
    Effect.gen(function* () {
      yield* reset({
        sends: [
          sendFailure("unavailable", 500),
          sendFailure("unavailable", 500),
          sendFailure("unavailable", 500),
          sendFailure("unavailable", 500),
          sendFailure("unavailable", 500),
        ],
      });

      yield* runWarmup();

      expect(store.sent).toHaveLength(4);
      expect(state.account?.warmupOutcome).toBe("Failed");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries a failed model listing and then starts the window", () =>
    Effect.gen(function* () {
      yield* reset({ listFailures: 1, sends: [{ _tag: "Sent", headers: sentStarted }] });

      yield* runWarmup();

      expect(store.listings).toBe(2);
      expect(store.sent).toMatchObject([{ model: MODELS[1] }]);
      expect(store.sent[0]?.sentAt).toBeGreaterThan(NOW);
      expect(state.account?.warmupOutcome).toBe("Started");
      expect(store.captured).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records a failure once the model listing keeps failing", () =>
    Effect.gen(function* () {
      yield* reset({ listFailures: 5 });

      yield* runWarmup();

      expect(store.listings).toBe(4);
      expect(store.sent).toStrictEqual([]);
      expect(state.account?.warmupOutcome).toBe("Failed");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("records a failure without retrying when no listed model fits", () =>
    Effect.gen(function* () {
      yield* reset({ models: [] });

      yield* runWarmup();

      expect(store.listings).toBe(1);
      expect(store.sent).toStrictEqual([]);
      expect(state.account?.warmupOutcome).toBe("Failed");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks for a reconnect after a 401 without retrying", () =>
    Effect.gen(function* () {
      yield* reset({ sends: [sendFailure("credentials_rejected", 401)] });

      yield* runWarmup();

      expect(store.sent).toHaveLength(1);
      expect(state.account?.warmupOutcome).toBe("NeedsReconnect");
      expect(capturedOutcomes().map(({ outcome }) => outcome)).toStrictEqual(["needs_reconnect"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a timed out send unverified without retrying it", () =>
    Effect.gen(function* () {
      yield* reset({ sends: [sendFailure("timeout"), { _tag: "Sent", headers: sentStarted }] });

      yield* runWarmup();

      expect(store.sent).toHaveLength(1);
      expect(state.account).toMatchObject({ warmupOutcome: "Unverified", warmupResetsAt: null });
      expect(capturedOutcomes().map(({ outcome }) => outcome)).toStrictEqual(["unverified"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the outcome when analytics delivery fails", () =>
    Effect.gen(function* () {
      yield* reset({ sends: [{ _tag: "Sent", headers: sentStarted }], posthogFails: true });

      yield* runWarmup();

      expect(state.account?.warmupOutcome).toBe("Started");
      expect(store.captured).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("recordWarmupFailure", () => {
  it.effect("records a failure for a day without an outcome", () =>
    Effect.gen(function* () {
      yield* reset();

      yield* recordWarmupFailure(PAYLOAD);

      expect(state.account?.warmupOutcome).toBe("Failed");
      expect(capturedOutcomes().map(({ outcome }) => outcome)).toStrictEqual(["failed"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a day that already has an outcome alone", () =>
    Effect.gen(function* () {
      yield* reset({
        account: accountRow({ warmupDayLocal: DAY_LOCAL, warmupOutcome: "Started" }),
      });

      yield* recordWarmupFailure(PAYLOAD);

      expect(state.account?.warmupOutcome).toBe("Started");
      expect(store.captured).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
