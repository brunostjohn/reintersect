import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Array, Cause, Effect, Exit, Layer, Option, Queue, Runtime, TestClock } from "effect";
import { sendWithFailover } from "#ai/adapters/sendWithFailover";
import { ModelCredentialsMissingError } from "#errors/index";
import { bindingKey } from "#services/modelAccounts/binding";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import {
  type AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  CredentialOwner,
  type MarkLimitedOptions,
  type ModelAccount,
  type RecordUsageOptions,
} from "#types/modelAuth";

type ClaudeCredentials = AllPossibleModelAuthTypesWithIgnoredDBAKeys<"AnthropicClaudeCode">;

type Responder = () => Response;

interface Mark {
  readonly kind: "limited" | "revoked";
  readonly accountId: string;
  readonly until: Option.Option<Date>;
  readonly family: Option.Option<string>;
}

interface RunOptions {
  readonly failover?: boolean;
  readonly signal?: AbortSignal;
  readonly modelId?: string;
  readonly affinityKey?: string;
  readonly pinnedAccountId?: string;
}

const PROVIDER = ModelProvider.AnthropicClaudeCode;
const NOW = Date.parse("2026-09-30T12:00:00Z");
const SOONER_RESET = 1_790_792_400;
const LATER_RESET = 1_791_288_000;
const MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const FABLE_MODEL_ID = "claude-fable-5-1";
const FABLE_RESET = 1_790_964_000;
const AFFINITY_KEY = "conversation-1";

const OWNER = CredentialOwner.User({ userId: "user-1" });

const SUCCESS_HEADERS = {
  "anthropic-ratelimit-unified-5h-reset": "1790792400",
  "anthropic-ratelimit-unified-5h-status": "allowed",
  "anthropic-ratelimit-unified-5h-utilization": "0.51",
  "anthropic-ratelimit-unified-7d-reset": "1791288000",
  "anthropic-ratelimit-unified-7d-status": "allowed",
  "anthropic-ratelimit-unified-7d-utilization": "0.14",
  "anthropic-ratelimit-unified-overage-status": "rejected",
  "anthropic-ratelimit-unified-representative-claim": "five_hour",
  "anthropic-ratelimit-unified-reset": "1790792400",
  "anthropic-ratelimit-unified-status": "allowed",
};

const errorBody = (type: string, message: string) =>
  JSON.stringify({ type: "error", error: { type, message } });

const succeeded = () => new Response('{"id":"msg_1"}', { status: 200, headers: SUCCESS_HEADERS });

const usageLimited = (resetSeconds: number) => () =>
  new Response(errorBody("rate_limit_error", `Usage limit reached until ${resetSeconds}`), {
    status: 429,
    headers: {
      "anthropic-ratelimit-unified-status": "rejected",
      "anthropic-ratelimit-unified-overage-status": "rejected",
      "anthropic-ratelimit-unified-reset": String(resetSeconds),
      "anthropic-ratelimit-unified-representative-claim": "five_hour",
    },
  });

const fableWeeklyLimited = () =>
  new Response(
    errorBody(
      "rate_limit_error",
      "This request would exceed your account's rate limit. Please try again later.",
    ),
    {
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-overage-status": "rejected",
        "anthropic-ratelimit-unified-representative-claim": "seven_day_overage_included",
        "anthropic-ratelimit-unified-5h-status": "allowed",
        "anthropic-ratelimit-unified-5h-utilization": "0.36",
        "anthropic-ratelimit-unified-7d-status": "allowed_warning",
        "anthropic-ratelimit-unified-7d-utilization": "0.88",
        "anthropic-ratelimit-unified-7d_oi-status": "rejected",
        "anthropic-ratelimit-unified-7d_oi-utilization": "1.0",
        "anthropic-ratelimit-unified-7d_oi-reset": String(FABLE_RESET),
        "anthropic-ratelimit-unified-7d_oi-surpassed-threshold": "1.0",
      },
    },
  );

const briefRateLimit = () =>
  new Response(errorBody("rate_limit_error", "Slow down"), {
    status: 429,
    headers: { "retry-after": "5" },
  });

const policyRejected = () =>
  new Response(errorBody("invalid_request_error", "Output blocked by content filtering policy"), {
    status: 400,
  });

const revoked = () =>
  new Response(errorBody("authentication_error", "OAuth token has been revoked"), {
    status: 401,
  });

const billing = () =>
  new Response(errorBody("billing_error", "Extra usage is required for this request"), {
    status: 400,
  });

const abortedSend = () => {
  throw new DOMException("The operation was aborted.", "AbortError");
};

const account = (id: string, createdAt: string): ModelAccount => ({
  id,
  provider: PROVIDER,
  createdAt: new Date(createdAt),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
});

const ACCOUNT_A = account("account-a", "2026-01-01T00:00:00Z");
const ACCOUNT_B = account("account-b", "2026-02-01T00:00:00Z");

const sessionUsed = (usedPercent: number) =>
  Option.some({ usedPercent, resetsAt: Option.some(new Date(SOONER_RESET * 1000)) });

const credentialsFor = (accountId: string): ClaudeCredentials => ({
  type: "AnthropicClaudeCode",
  id: accountId,
  accessToken: `access-${accountId}`,
  refreshToken: `refresh-${accountId}`,
  expiresAt: null,
  accountId: null,
  email: null,
  deviceId: `device-${accountId}`,
});

const makeHarness = Effect.fn("test.sendWithFailover.harness")(function* (
  accounts: readonly ModelAccount[],
  responders: Readonly<Record<string, Responder>>,
) {
  const recorded = yield* Queue.unbounded<RecordUsageOptions>();
  const marks: Mark[] = [];
  const sent: string[] = [];
  const listed: CredentialOwner[] = [];
  const redisCommands: string[] = [];
  const redisValues = new Map<string, unknown>();

  const credentialsLayer = Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: ({ owner }: { readonly owner: CredentialOwner }) =>
      Effect.sync(() => listed.push(owner)).pipe(Effect.as(accounts)),
    getCredentials: ({ accountId }: { readonly accountId: string }) =>
      Effect.succeed(
        Option.map(
          Array.findFirst(accounts, ({ id }) => id === accountId),
          ({ id }) => credentialsFor(id),
        ),
      ),
    recordUsage: (options: RecordUsageOptions) => Queue.offer(recorded, options),
    markLimited: ({ accountId, until, family }: MarkLimitedOptions) =>
      Effect.sync(() =>
        marks.push({ kind: "limited", accountId, until: Option.some(until), family }),
      ),
    markRevoked: ({ accountId }: { readonly accountId: string }) =>
      Effect.sync(() =>
        marks.push({ kind: "revoked", accountId, until: Option.none(), family: Option.none() }),
      ),
  } as unknown as typeof UserModelCredentialsProvider.Service);
  const redisLayer = Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => redisCommands.push(`get ${key}`)).pipe(Effect.as(null)),
    set: (key: string, value: unknown) =>
      Effect.sync(() => {
        redisCommands.push(`set ${key}`);
        redisValues.set(key, value);
      }).pipe(Effect.as(true)),
    expire: (key: string) =>
      Effect.sync(() => redisCommands.push(`expire ${key}`)).pipe(Effect.as(true)),
  } as never);
  const layer = Layer.merge(credentialsLayer, redisLayer);

  const send = (credentials: ClaudeCredentials) => {
    sent.push(credentials.accessToken);

    return new Promise<Response>((resolve) =>
      resolve(responders[credentials.id]?.() ?? new Response(null, { status: 500 })),
    );
  };

  const run = ({
    failover = true,
    signal = new AbortController().signal,
    modelId = "claude-opus-4-5",
    affinityKey,
    pinnedAccountId,
  }: RunOptions = {}) =>
    sendWithFailover({
      provider: PROVIDER,
      owner: OWNER,
      modelId: Option.some(modelId),
      affinityKey: Option.fromNullable(affinityKey),
      pinnedAccountId: Option.fromNullable(pinnedAccountId),
      url: MESSAGES_URL,
      signal,
      failover,
      send,
    }).pipe(Effect.provide(layer));

  return { recorded, marks, sent, listed, redisCommands, redisValues, run, layer };
});

describe("sendWithFailover", () => {
  it.effect("re-sends a usage-limited request to the next account", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const accepted = succeeded();
      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: usageLimited(SOONER_RESET),
        [ACCOUNT_B.id]: () => accepted,
      });

      const response = yield* harness.run();
      const usage = yield* Queue.take(harness.recorded);

      expect(response).toBe(accepted);
      expect(response.bodyUsed).toBe(false);
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
      expect(harness.marks).toEqual([
        {
          kind: "limited",
          accountId: ACCOUNT_A.id,
          until: Option.some(new Date(SOONER_RESET * 1000)),
          family: Option.none(),
        },
      ]);
      expect(usage.accountId).toBe(ACCOUNT_B.id);
      expect(usage.clearsLimit).toBe(true);
      expect(usage.throttled).toBe(true);
      expect(usage.usage.session).toEqual(
        Option.some({ usedPercent: 51, resetsAt: Option.some(new Date(SOONER_RESET * 1000)) }),
      );
    }),
  );

  it.effect("limits only the model family when its weekly allowance runs out", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: fableWeeklyLimited,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run({ modelId: FABLE_MODEL_ID });

      expect(response.status).toBe(200);
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
      expect(harness.marks).toEqual([
        {
          kind: "limited",
          accountId: ACCOUNT_A.id,
          until: Option.some(new Date(FABLE_RESET * 1000)),
          family: Option.some("fable"),
        },
      ]);
    }),
  );

  it.effect("limits the whole account when the model has no known family", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: fableWeeklyLimited,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run({ modelId: "fixture:model" });

      expect(response.status).toBe(200);
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
      expect(harness.marks).toEqual([
        {
          kind: "limited",
          accountId: ACCOUNT_A.id,
          until: Option.some(new Date(FABLE_RESET * 1000)),
          family: Option.none(),
        },
      ]);
    }),
  );

  it.effect("counts accounts exhausted on one model family toward the exhausted header", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: fableWeeklyLimited,
        [ACCOUNT_B.id]: fableWeeklyLimited,
      });

      const response = yield* harness.run({ modelId: FABLE_MODEL_ID });

      expect(response.status).toBe(429);
      expect(response.headers.get("x-reintersect-exhausted-accounts")).toBe("2");
      expect(harness.marks.map(({ family }) => family)).toEqual([
        Option.some("fable"),
        Option.some("fable"),
      ]);
    }),
  );

  it.effect("returns a briefly rate-limited response without failing over", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: briefRateLimit,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run();

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("5");
      expect(yield* Effect.promise(() => response.text())).toBe(
        errorBody("rate_limit_error", "Slow down"),
      );
      expect(harness.sent).toEqual(["access-account-a"]);
      expect(harness.marks).toEqual([]);
    }),
  );

  it.effect("returns a policy rejection without failing over", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: policyRejected,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run();

      expect(response.status).toBe(400);
      expect(yield* Effect.promise(() => response.text())).toContain("content filtering policy");
      expect(harness.sent).toEqual(["access-account-a"]);
      expect(harness.marks).toEqual([]);
    }),
  );

  it.effect("marks revoked credentials and fails over", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: revoked,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run();

      expect(response.status).toBe(200);
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
      expect(harness.marks).toEqual([
        { kind: "revoked", accountId: ACCOUNT_A.id, until: Option.none(), family: Option.none() },
      ]);
    }),
  );

  it.effect("fails over on a billing failure without marking the account", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: billing,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run();

      expect(response.status).toBe(200);
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
      expect(harness.marks).toEqual([]);
    }),
  );

  it.effect("returns the failure with the earliest reset once every account is exhausted", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: usageLimited(LATER_RESET),
        [ACCOUNT_B.id]: usageLimited(SOONER_RESET),
      });

      const response = yield* harness.run();

      expect(response.status).toBe(429);
      expect(response.headers.get("anthropic-ratelimit-unified-reset")).toBe(String(SOONER_RESET));
      expect(response.headers.get("x-reintersect-exhausted-accounts")).toBe("2");
      expect(yield* Effect.promise(() => response.text())).toContain(String(SOONER_RESET));
      expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
    }),
  );

  it.effect("prefers a failure with a reset and counts only limited accounts as exhausted", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: billing,
        [ACCOUNT_B.id]: usageLimited(LATER_RESET),
      });

      const response = yield* harness.run();

      expect(response.status).toBe(429);
      expect(response.headers.has("x-reintersect-exhausted-accounts")).toBe(false);
      expect(yield* Effect.promise(() => response.text())).toContain(String(LATER_RESET));
    }),
  );

  it.effect("returns a single exhausted account's failure without the exhausted header", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A], {
        [ACCOUNT_A.id]: usageLimited(SOONER_RESET),
      });

      const response = yield* harness.run();

      expect(response.status).toBe(429);
      expect(response.headers.has("x-reintersect-exhausted-accounts")).toBe(false);
      expect(harness.sent).toEqual(["access-account-a"]);
    }),
  );

  it.effect("stops after the current response once the request is aborted", () => {
    const controller = new AbortController();

    return Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: () => {
          controller.abort();

          return usageLimited(SOONER_RESET)();
        },
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run({ signal: controller.signal });

      expect(response.status).toBe(429);
      expect(harness.sent).toEqual(["access-account-a"]);
    });
  });

  it.effect("sends once and returns the response untouched when failover is off", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const limited = usageLimited(SOONER_RESET)();
      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: () => limited,
        [ACCOUNT_B.id]: succeeded,
      });

      const response = yield* harness.run({ failover: false });

      expect(response).toBe(limited);
      expect(response.bodyUsed).toBe(false);
      expect(harness.sent).toEqual(["access-account-a"]);
      expect(harness.marks).toEqual([]);
    }),
  );

  it.effect("keeps a send rejection as a defect with the original name", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: abortedSend,
      });

      const exit = yield* Effect.exit(harness.run());

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toHaveProperty("name", "AbortError");
      expect(harness.sent).toEqual(["access-account-a"]);
    }),
  );

  it("rejects the runtime promise with a failure whose cause keeps the rejection name", async () => {
    const rejection = await Effect.runPromise(
      Effect.flatMap(makeHarness([ACCOUNT_A], { [ACCOUNT_A.id]: abortedSend }), ({ run }) => run()),
    ).catch((error: unknown) => error);

    expect(Runtime.isFiberFailure(rejection)).toBe(true);
    expect(
      Runtime.isFiberFailure(rejection) && Cause.squash(rejection[Runtime.FiberFailureCauseId]),
    ).toHaveProperty("name", "AbortError");
  });

  it.effect(
    "sends to the pinned account without ranking accounts or binding the conversation",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const busy = { ...ACCOUNT_A, session: sessionUsed(90) };
        const idle = { ...ACCOUNT_B, session: sessionUsed(10) };
        const harness = yield* makeHarness([busy, idle], {
          [busy.id]: succeeded,
          [idle.id]: succeeded,
        });

        const pinned = yield* harness.run({ affinityKey: AFFINITY_KEY, pinnedAccountId: busy.id });
        const usage = yield* Queue.take(harness.recorded);

        expect(pinned.status).toBe(200);
        expect(harness.sent).toEqual(["access-account-a"]);
        expect(harness.listed).toEqual([]);
        expect(harness.redisCommands).toEqual([]);
        expect(usage.accountId).toBe(busy.id);
        expect(usage.throttled).toBe(true);

        yield* harness.run({ affinityKey: AFFINITY_KEY });

        expect(harness.sent).toEqual(["access-account-a", "access-account-b"]);
        expect(
          harness.redisValues.get(
            bindingKey({ owner: OWNER, provider: PROVIDER, affinityKey: AFFINITY_KEY }),
          ),
        ).toBe(idle.id);
      }),
  );

  it.effect(
    "marks a usage-limited pinned account and returns its failure without failing over",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);

        const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
          [ACCOUNT_A.id]: usageLimited(SOONER_RESET),
          [ACCOUNT_B.id]: succeeded,
        });

        const response = yield* harness.run({ pinnedAccountId: ACCOUNT_A.id });

        expect(response.status).toBe(429);
        expect(response.headers.has("x-reintersect-exhausted-accounts")).toBe(false);
        expect(yield* Effect.promise(() => response.text())).toContain(String(SOONER_RESET));
        expect(harness.sent).toEqual(["access-account-a"]);
        expect(harness.marks).toEqual([
          {
            kind: "limited",
            accountId: ACCOUNT_A.id,
            until: Option.some(new Date(SOONER_RESET * 1000)),
            family: Option.none(),
          },
        ]);
      }),
  );

  it.effect("fails with missing credentials when the pinned account has none", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness([ACCOUNT_A, ACCOUNT_B], {
        [ACCOUNT_A.id]: succeeded,
        [ACCOUNT_B.id]: succeeded,
      });

      const exit = yield* Effect.exit(harness.run({ pinnedAccountId: "account-removed" }));

      expect(exit).toStrictEqual(
        Exit.fail(new ModelCredentialsMissingError({ provider: PROVIDER })),
      );
      expect(harness.sent).toEqual([]);
    }),
  );

  it.effect("fails with missing credentials when the provider has no accounts", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness([], {});

      const exit = yield* Effect.exit(harness.run());

      expect(exit).toStrictEqual(
        Exit.fail(new ModelCredentialsMissingError({ provider: PROVIDER })),
      );
      expect(harness.sent).toEqual([]);
    }),
  );
});
