import type { CodexRequestContext } from "#ai/adapters/codex/types";
import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";

const captured = vi.hoisted(() => ({
  provider: undefined as Record<string, unknown> | undefined,
  fetchOptions: undefined as Record<string, unknown> | undefined,
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: (options: Record<string, unknown>) => {
    captured.provider = options;

    return { responses: (modelId: string) => `model:${modelId}` };
  },
}));

vi.mock("#ai/adapters/codex/fetch", () => ({
  createCodexFetch: (options: Record<string, unknown>) => {
    captured.fetchOptions = options;

    return "fetch";
  },
}));

const { createCodex } = await import("#ai/adapters/codex/create");
const { CODEX_BASE_URL } = await import("#ai/adapters/codex/constants");
const { UserModelCredentialsProvider } = await import("#services/userModelCredentials/context");

const STORED: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"OpenAICodex"> = {
  type: "OpenAICodex",
  id: "auth_1",
  accessToken: "access-1",
  refreshToken: "refresh-secret",
  idToken: "id-1",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "acct-1",
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
};

const credentialCalls = { count: 0 };

const providerStub = (stored: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"OpenAICodex">) =>
  Layer.succeed(UserModelCredentialsProvider, {
    getCredentials: () => {
      credentialCalls.count += 1;

      return Effect.succeed(
        Option.some({ ...stored, accessToken: `access-${credentialCalls.count}` }),
      );
    },
  } as unknown as typeof UserModelCredentialsProvider.Service);

const ProviderStub = providerStub(STORED);

class ResolveContextFailed extends Schema.TaggedError<ResolveContextFailed>()(
  "ResolveContextFailed",
  { cause: Schema.Defect },
) {}

const resolveContext = () =>
  Effect.tryPromise({
    try:
      (captured.fetchOptions?.resolveRequestContext as () => Promise<CodexRequestContext>) ??
      (() => Promise.reject(new Error("the fetch factory never received a resolver"))),
    catch: (cause) => new ResolveContextFailed({ cause }),
  });

describe("createCodex", () => {
  it.effect("points the OpenAI SDK at the Codex backend through the adapter fetch", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* createCodex("usr_1");

      expect(captured.provider?.baseURL).toBe(CODEX_BASE_URL);
      expect(captured.provider?.fetch).toBe("fetch");
      expect(captured.provider?.apiKey).not.toBe("access-1");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("returns a responses model factory", () =>
    Effect.gen(function* () {
      const adapter = yield* createCodex("usr_1");

      expect(adapter("gpt-5.6-sol")).toBe("model:gpt-5.6-sol");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("forwards the request options to the fetch", () =>
    Effect.gen(function* () {
      const options = { reasoningEffort: "max", reasoningSummary: "detailed" } as const;

      yield* createCodex("usr_1", options);

      expect(captured.fetchOptions?.options).toStrictEqual(options);
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("asks the provider for credentials on every request", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* createCodex("usr_1");
      expect(credentialCalls.count).toBe(0);

      const first = yield* resolveContext();
      const second = yield* resolveContext();

      expect(credentialCalls.count).toBe(2);
      expect(first).toStrictEqual({ accessToken: "access-1", accountId: "acct-1" });
      expect(second).toStrictEqual({ accessToken: "access-2", accountId: "acct-1" });
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("never hands the refresh token to the SDK", () =>
    Effect.gen(function* () {
      yield* createCodex("usr_1");

      const context = yield* resolveContext();

      expect(context).not.toHaveProperty("refreshToken");
      expect(JSON.stringify(captured.provider)).not.toContain("refresh-secret");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("rejects a request when the stored credentials carry no account id", () =>
    Effect.gen(function* () {
      yield* createCodex("usr_1");

      const exit = yield* Effect.exit(resolveContext());

      expect(Exit.isFailure(exit)).toBe(true);
    }).pipe(Effect.provide(providerStub({ ...STORED, accountId: null }))),
  );
});
