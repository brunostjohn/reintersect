import type { AnthropicProvider, AnthropicProviderSettings } from "@ai-sdk/anthropic";
import type { KeyValueStore } from "@effect/platform";
import type { ClaudeCodeFetchOptions } from "#ai/adapters/claudeCode/fetch";
import type { RedisClientService } from "#services/redis";
import { describe, expect, it } from "@effect/vitest";
import { generateText } from "ai";
import { Cause, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { CLAUDE_CODE_PLACEHOLDER_TOKEN } from "#ai/adapters/claudeCode/constants";
import { RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisTestLayer } from "#testFixtures/redis";
import {
  type AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  CredentialOwner,
  type MarkLimitedOptions,
  type ModelAccount,
} from "#types/modelAuth";

const captured = vi.hoisted(() => ({
  provider: undefined as AnthropicProviderSettings | undefined,
  fetchOptions: undefined as ClaudeCodeFetchOptions | undefined,
  seen: [] as Request[],
  respond: (_request: Request) => Promise.reject<Response>(new Error("no responder")),
}));

vi.mock("@ai-sdk/anthropic", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ai-sdk/anthropic")>();

  return {
    ...actual,
    createAnthropic: (options: AnthropicProviderSettings) => {
      captured.provider = options;

      return actual.createAnthropic(options);
    },
  };
});

vi.mock("#ai/adapters/claudeCode/fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/adapters/claudeCode/fetch")>();

  return {
    ...actual,
    createClaudeCodeFetch: (options: ClaudeCodeFetchOptions) => {
      captured.fetchOptions = options;

      return actual.createClaudeCodeFetch({
        ...options,
        fetchImplementation: (input, init) => {
          const request = new Request(input, init);

          captured.seen.push(request);

          return captured.respond(request);
        },
      });
    },
  };
});

const { createClaudeCode } = await import("#ai/adapters/claudeCode/create");
const { UserModelCredentialsProvider } = await import("#services/userModelCredentials/context");

const USAGE_RESET = 1_790_792_400;
const ANTHROPIC_RESPONSE = `{"id":"msg_test","type":"message","role":"assistant","model":"claude-sonnet-4-6","content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn","stop_sequence":null,"usage":{"input_tokens":1,"output_tokens":1}}`;

const STORED: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"AnthropicClaudeCode"> = {
  type: "AnthropicClaudeCode",
  id: "auth_1",
  accessToken: "access-1",
  refreshToken: "refresh-secret",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  email: "someone@example.com",
  deviceId: "f".repeat(64),
};

const account = (id: string, createdAt: string): ModelAccount => ({
  id,
  provider: "AnthropicClaudeCode",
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

const ACCOUNT_A = account("auth_a", "2026-01-01T00:00:00Z");
const ACCOUNT_B = account("auth_b", "2026-02-01T00:00:00Z");

interface ProviderState {
  accounts: readonly ModelAccount[];
  credentialCalls: number;
  limited: string[];
}

const providerState = (accounts: readonly ModelAccount[]): ProviderState => ({
  accounts,
  credentialCalls: 0,
  limited: [],
});

const testLayer = (state: ProviderState) =>
  Layer.mergeAll(
    RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisTestLayer)),
    Layer.succeed(UserModelCredentialsProvider, {
      listAccounts: () => Effect.sync(() => state.accounts),
      getCredentials: ({ accountId }: { readonly accountId: string }) =>
        Effect.sync(() => {
          state.credentialCalls += 1;

          return Option.some({
            ...STORED,
            id: accountId,
            accessToken: `access-${accountId}-${state.credentialCalls}`,
          });
        }),
      recordUsage: () => Effect.void,
      markLimited: ({ accountId }: MarkLimitedOptions) =>
        Effect.sync(() => {
          state.limited.push(accountId);
        }),
      markRevoked: () => Effect.void,
    } as unknown as typeof UserModelCredentialsProvider.Service),
  );

const accepted = () =>
  Promise.resolve(
    new Response(ANTHROPIC_RESPONSE, { headers: { "content-type": "application/json" } }),
  );

const usageLimited = () =>
  Promise.resolve(
    new Response(
      JSON.stringify({
        type: "error",
        error: { type: "rate_limit_error", message: "Usage limit reached" },
      }),
      {
        status: 429,
        headers: {
          "anthropic-ratelimit-unified-status": "rejected",
          "anthropic-ratelimit-unified-overage-status": "rejected",
          "anthropic-ratelimit-unified-reset": String(USAGE_RESET),
          "anthropic-ratelimit-unified-representative-claim": "five_hour",
        },
      },
    ),
  );

const respondWith = (respond: (request: Request) => Promise<Response>) => {
  captured.provider = undefined;
  captured.fetchOptions = undefined;
  captured.seen = [];
  captured.respond = respond;
};

const bearers = () => captured.seen.map((request) => request.headers.get("authorization"));

const sessions = () =>
  captured.seen.map((request) => request.headers.get("x-claude-code-session-id"));

const makeProvider = Effect.fn("test.createClaudeCode.makeProvider")(function* (
  affinityKey?: string,
) {
  const runtime = yield* Effect.runtime<RedisClientService | KeyValueStore.KeyValueStore>();

  return yield* createClaudeCode(CredentialOwner.User({ userId: "usr_1" }), {
    runtime,
    affinityKey,
  });
});

const generate = (provider: AnthropicProvider) =>
  Effect.promise(() =>
    generateText({
      model: provider("claude-sonnet-4-6"),
      prompt: "Reply with exactly: PROBE_OK",
      maxRetries: 0,
    }),
  );

describe("createClaudeCode", () => {
  it.effect("configures the SDK with a placeholder token that never reaches the wire", () => {
    const state = providerState([ACCOUNT_A]);

    return Effect.gen(function* () {
      respondWith(accepted);

      yield* generate(yield* makeProvider());

      expect(captured.provider?.authToken).toBe(CLAUDE_CODE_PLACEHOLDER_TOKEN);
      expect(captured.provider).not.toHaveProperty("apiKey");
      expect(captured.provider?.baseURL).toBe("https://api.anthropic.com/v1");
      expect(bearers()).toEqual(["Bearer access-auth_a-1"]);
      expect(captured.seen[0].headers.has("x-api-key")).toBe(false);
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("fails when the user has no Claude account", () => {
    const state = providerState([]);

    return Effect.gen(function* () {
      respondWith(accepted);

      const error = yield* Effect.flip(makeProvider());

      expect(Cause.isNoSuchElementException(error)).toBe(true);
      expect(state.credentialCalls).toBe(0);
      expect(captured.fetchOptions).toBeUndefined();
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("reads credentials for every request and keeps the account's session", () => {
    const state = providerState([ACCOUNT_A]);

    return Effect.gen(function* () {
      respondWith(accepted);

      const provider = yield* makeProvider();

      expect(state.credentialCalls).toBe(0);

      yield* generate(provider);
      yield* generate(provider);

      expect(bearers()).toEqual(["Bearer access-auth_a-1", "Bearer access-auth_a-2"]);
      expect(sessions()[0]).toBe(sessions()[1]);
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("fails over to the next account when the first reached its usage limit", () => {
    const state = providerState([ACCOUNT_A, ACCOUNT_B]);

    return Effect.gen(function* () {
      respondWith((request) =>
        request.headers.get("authorization")?.includes(ACCOUNT_A.id) ? usageLimited() : accepted(),
      );

      const result = yield* generate(yield* makeProvider());

      expect(result.text).toBe("ok");
      expect(bearers()).toEqual(["Bearer access-auth_a-1", "Bearer access-auth_b-2"]);
      expect(sessions()[0]).not.toBe(sessions()[1]);
      expect(state.limited).toEqual([ACCOUNT_A.id]);
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("keeps each adapter and conversation on its account as headroom shifts", () => {
    const state = providerState([ACCOUNT_A, ACCOUNT_B]);

    return Effect.gen(function* () {
      respondWith(accepted);

      const adapter = yield* makeProvider();

      yield* generate(adapter);
      yield* generate(yield* makeProvider("chat_1"));

      state.accounts = [
        { ...ACCOUNT_A, session: Option.some({ usedPercent: 90, resetsAt: Option.none() }) },
        ACCOUNT_B,
      ];

      yield* generate(adapter);
      yield* generate(yield* makeProvider("chat_1"));
      yield* generate(yield* makeProvider());

      expect(bearers().map((bearer) => bearer?.split("-")[1])).toEqual([
        ACCOUNT_A.id,
        ACCOUNT_A.id,
        ACCOUNT_A.id,
        ACCOUNT_A.id,
        ACCOUNT_B.id,
      ]);
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("rejects with the transport's abort error so the SDK sees a cancellation", () => {
    const state = providerState([ACCOUNT_A]);

    return Effect.gen(function* () {
      respondWith(() =>
        Promise.reject(new DOMException("The operation was aborted.", "AbortError")),
      );

      const provider = yield* makeProvider();
      const rejection = yield* Effect.promise(() =>
        generateText({
          model: provider("claude-sonnet-4-6"),
          prompt: "Reply with exactly: PROBE_OK",
          maxRetries: 0,
        }).then(
          () => undefined,
          (error: unknown) => error,
        ),
      );

      expect(rejection).toBeInstanceOf(Error);
      expect(rejection).toHaveProperty("name", "AbortError");
    }).pipe(Effect.provide(testLayer(state)));
  });

  it.effect("never hands the refresh token to the SDK or the wire", () => {
    const state = providerState([ACCOUNT_A]);

    return Effect.gen(function* () {
      respondWith(accepted);

      yield* generate(yield* makeProvider());

      const sent = yield* Effect.promise(() => captured.seen[0].text());

      expect(JSON.stringify(captured.provider)).not.toContain("refresh-secret");
      expect(captured.provider).not.toHaveProperty("refreshToken");
      expect(captured.fetchOptions).not.toHaveProperty("refreshToken");
      expect(sent).not.toContain("refresh-secret");
      expect(JSON.stringify([...captured.seen[0].headers])).not.toContain("refresh-secret");
    }).pipe(Effect.provide(testLayer(state)));
  });
});
