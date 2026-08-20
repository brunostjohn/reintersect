import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";

const captured = vi.hoisted(() => ({ options: undefined as Record<string, unknown> | undefined }));

vi.mock("@opencoredev/loginwithchatgpt-ai", () => ({
  createChatGPT: (options: Record<string, unknown>) => {
    captured.options = options;

    return "provider";
  },
}));

const { createCodex } = await import("#ai/adapters/codex");
const { CODEX_CLIENT_VERSION } = await import(
  "#services/userModelCredentials/adapters/codex/constants"
);
const { UserModelCredentialsProvider } = await import("#services/userModelCredentials/context");

const EXPIRES_AT = new Date("2099-01-01T00:00:00.000Z");

const STORED: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"OpenAICodex"> = {
  type: "OpenAICodex",
  id: "auth_1",
  accessToken: "access-1",
  refreshToken: "refresh-1",
  idToken: "id-1",
  expiresAt: EXPIRES_AT,
  accountId: "acct-1",
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
};

const credentialCalls = { count: 0 };

const ProviderStub = Layer.succeed(UserModelCredentialsProvider, {
  getCredentials: () => {
    credentialCalls.count += 1;

    return Effect.succeed(Option.some(STORED));
  },
} as unknown as typeof UserModelCredentialsProvider.Service);

describe("createCodex", () => {
  it.effect("hands the SDK a resolver instead of a token snapshot", () =>
    Effect.gen(function* () {
      yield* createCodex("usr_1");

      expect(typeof captured.options?.credentials).toBe("function");
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("pins the same client version the models endpoint is asked for", () =>
    Effect.gen(function* () {
      yield* createCodex("usr_1");

      expect(captured.options?.clientVersion).toBe(CODEX_CLIENT_VERSION);
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("withholds the refresh token so the SDK cannot spend it", () =>
    Effect.gen(function* () {
      yield* createCodex("usr_1");

      const credentials = captured.options?.credentials as () => Promise<Record<string, unknown>>;

      const resolved = yield* Effect.promise(() => credentials());

      expect(resolved).not.toHaveProperty("refreshToken");
      expect(resolved.accessToken).toBe("access-1");
      expect(resolved.expiresAt).toBe(EXPIRES_AT.getTime());
    }).pipe(Effect.provide(ProviderStub)),
  );

  it.effect("asks the provider again on every resolve", () =>
    Effect.gen(function* () {
      credentialCalls.count = 0;

      yield* createCodex("usr_1");

      const credentials = captured.options?.credentials as () => Promise<Record<string, unknown>>;

      yield* Effect.promise(() => credentials());
      yield* Effect.promise(() => credentials());

      expect(credentialCalls.count).toBe(2);
    }).pipe(Effect.provide(ProviderStub)),
  );
});
