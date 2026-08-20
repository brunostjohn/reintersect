import type { KeyValueStore } from "@effect/platform";
import type { ClaudeCodeRequestContext } from "#ai/adapters/claudeCode/types";
import type { RedisClientService } from "#services/redis";
import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisTestLayer } from "#testFixtures/redis";

const captured = vi.hoisted(() => ({
  provider: undefined as Record<string, unknown> | undefined,
  fetchOptions: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@ai-sdk/anthropic", () => ({
  createAnthropic: (options: Record<string, unknown>) => {
    captured.provider = options;

    return "provider";
  },
}));

vi.mock("#ai/adapters/claudeCode/fetch", () => ({
  createClaudeCodeFetch: (options: Record<string, unknown>) => {
    captured.fetchOptions = options;

    return "fetch";
  },
}));

const { createClaudeCode } = await import("#ai/adapters/claudeCode/create");
const { UserModelCredentialsProvider } = await import("#services/userModelCredentials/context");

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

const credentialCalls = { count: 0 };

const ProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => {
    credentialCalls.count += 1;

    return Effect.succeed(
      Option.some({ ...STORED, accessToken: `access-${credentialCalls.count}` }),
    );
  },
} as unknown as typeof UserModelCredentialsProvider.Service);

const CreateTestLayer = Layer.mergeAll(
  RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisTestLayer)),
  ProviderStub,
);

const makeProvider = Effect.gen(function* () {
  const runtime = yield* Effect.runtime<RedisClientService | KeyValueStore.KeyValueStore>();

  return yield* createClaudeCode("usr_1", { runtime });
});

const resolveContext = () =>
  Effect.promise(
    (captured.fetchOptions?.resolveRequestContext as () => Promise<ClaudeCodeRequestContext>) ??
      (() => Promise.reject(new Error("the fetch factory never received a resolver"))),
  );

describe("createClaudeCode", () => {
  it.effect("configures the SDK with a real OAuth auth token", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* makeProvider;

      expect(captured.provider?.authToken).toBe("access-1");
      expect(captured.provider).not.toHaveProperty("apiKey");
      expect(captured.provider?.baseURL).toBe("https://api.anthropic.com/v1");
      expect(captured.provider?.fetch).toBe("fetch");
    }).pipe(Effect.provide(CreateTestLayer)),
  );

  it.effect("asks the provider for credentials on every request", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* makeProvider;
      expect(credentialCalls.count).toBe(1);

      const first = yield* resolveContext();
      const second = yield* resolveContext();

      expect(credentialCalls.count).toBe(3);
      expect(first.account.accessToken).toBe("access-2");
      expect(second.account.accessToken).toBe("access-3");
    }).pipe(Effect.provide(CreateTestLayer)),
  );

  it.effect("keeps one session for the credential record across requests", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* makeProvider;

      const first = yield* resolveContext();
      const second = yield* resolveContext();

      expect(first.sessionId).toBe(second.sessionId);
      expect(first.account.id).toBe("auth_1");
      expect(second.account.id).toBe("auth_1");
    }).pipe(Effect.provide(CreateTestLayer)),
  );

  it.effect("never hands the refresh token to the SDK", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* makeProvider;

      expect(JSON.stringify(captured.provider)).not.toContain("refresh-secret");
      expect(captured.provider).not.toHaveProperty("refreshToken");
      expect(captured.fetchOptions).not.toHaveProperty("refreshToken");
    }).pipe(Effect.provide(CreateTestLayer)),
  );
});
