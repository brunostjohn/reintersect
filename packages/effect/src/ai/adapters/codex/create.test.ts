import type { CodexFetch } from "#ai/adapters/codex/types";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Layer, Option, Schema } from "effect";
import { afterEach, vi } from "vitest";
import { CODEX_BASE_URL, CODEX_PLACEHOLDER_API_KEY } from "#ai/adapters/codex/constants";
import { createCodex } from "#ai/adapters/codex/create";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import {
  type AllPossibleModelAuthTypesWithIgnoredDBAKeys,
  CredentialOwner,
  type ModelAccount,
} from "#types/modelAuth";

type CodexCredentials = AllPossibleModelAuthTypesWithIgnoredDBAKeys<"OpenAICodex">;

type Respond = (request: Request) => Response;

interface LimitMark {
  readonly accountId: string;
  readonly until: Date;
}

interface ProviderStubOptions {
  readonly accounts?: readonly ModelAccount[];
  readonly credentials?: (accountId: string) => CodexCredentials;
}

const captured = vi.hoisted(() => ({
  provider: undefined as Record<string, unknown> | undefined,
  fetch: (() => Promise.reject(new Error("createCodex never built a fetch"))) as CodexFetch,
}));

vi.mock("@ai-sdk/openai", () => ({
  createOpenAI: (options: Record<string, unknown>) => {
    captured.provider = options;
    captured.fetch = options.fetch as CodexFetch;

    return { responses: (modelId: string) => `model:${modelId}` };
  },
}));

const RESPONSES_URL = `${CODEX_BASE_URL}/responses`;
const RESET_AT = 1_790_792_400;

const account = (id: string, createdAt: string): ModelAccount => ({
  id,
  provider: "OpenAICodex",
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

const credentialsFor = (accountId: string): CodexCredentials => ({
  type: "OpenAICodex",
  id: accountId,
  accessToken: `access-${accountId}`,
  refreshToken: "refresh-secret",
  idToken: "id-1",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: `chatgpt-${accountId}`,
  email: "someone@example.com",
  scope: null,
  tokenType: "Bearer",
});

const providerStub = ({
  accounts = [ACCOUNT_A, ACCOUNT_B],
  credentials = credentialsFor,
}: ProviderStubOptions = {}) => {
  const lookups: string[] = [];
  const limited: LimitMark[] = [];

  const layer = Layer.succeed(UserModelCredentialsProvider, {
    listAccounts: () => Effect.succeed(accounts),
    getCredentials: ({ accountId }: { readonly accountId: string }) =>
      Effect.sync(() => {
        lookups.push(accountId);

        return Option.some(credentials(accountId));
      }),
    recordUsage: () => Effect.void,
    markLimited: ({ accountId, until }: LimitMark) =>
      Effect.sync(() => void limited.push({ accountId, until })),
    markRevoked: () => Effect.void,
  } as unknown as typeof UserModelCredentialsProvider.Service);

  return { layer, lookups, limited };
};

const byBearer =
  (replies: Readonly<Record<string, () => Response>>): Respond =>
  (request) =>
    replies[request.headers.get("authorization") ?? ""]?.() ?? new Response("{}");

const stubTransport = (respond: Respond) => {
  const seen: Request[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      if (!(input instanceof Request)) return Promise.reject(new Error("expected a Request"));

      seen.push(input);

      return Promise.resolve(respond(input));
    }),
  );

  return seen;
};

class FetchRejected extends Schema.TaggedError<FetchRejected>()("FetchRejected", {
  rejection: Schema.Defect,
}) {}

const adapterFetch = () =>
  Effect.tryPromise({
    try: () =>
      captured.fetch(RESPONSES_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "gpt-5.6-sol", input: [] }),
      }),
    catch: (rejection) => new FetchRejected({ rejection }),
  });

const usageLimited = () =>
  new Response(JSON.stringify({ error: { type: "usage_limit_reached", message: "Limit hit" } }), {
    status: 429,
    headers: {
      "content-type": "application/json",
      "x-codex-rate-limit-reached-type": "usage_limit_reached",
      "x-codex-primary-reset-at": String(RESET_AT),
      "x-codex-primary-window-minutes": "300",
    },
  });

const completedStream = () =>
  new Response('data: {"type":"response.completed","response":{"id":"resp_b"}}\n\n', {
    headers: { "content-type": "text/event-stream" },
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createCodex", () => {
  it.effect("points the OpenAI SDK at the Codex backend through the adapter fetch", () =>
    Effect.gen(function* () {
      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      expect(captured.provider?.baseURL).toBe(CODEX_BASE_URL);
      expect(captured.provider?.apiKey).toBe(CODEX_PLACEHOLDER_API_KEY);
      expect(captured.provider?.fetch).toBeTypeOf("function");
    }).pipe(Effect.provide(providerStub().layer)),
  );

  it.effect("returns a responses model factory", () =>
    Effect.gen(function* () {
      const adapter = yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      expect(adapter("gpt-5.6-sol")).toBe("model:gpt-5.6-sol");
    }).pipe(Effect.provide(providerStub().layer)),
  );

  it.effect("fails when the user has no ChatGPT account", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(createCodex(CredentialOwner.User({ userId: "usr_1" })));

      expect(Cause.isNoSuchElementException(error)).toBe(true);
    }).pipe(Effect.provide(providerStub({ accounts: [] }).layer)),
  );

  it.effect("reads the selected account's credentials on every request, never at creation", () => {
    const provider = providerStub();

    return Effect.gen(function* () {
      const seen = stubTransport(() => new Response('{"id":"resp_1","output":[]}'));

      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      expect(provider.lookups).toStrictEqual([]);

      yield* adapterFetch();
      yield* adapterFetch();

      expect(provider.lookups).toStrictEqual(["auth_a", "auth_a"]);
      expect(seen[0]?.headers.get("authorization")).toBe("Bearer access-auth_a");
      expect(seen[0]?.headers.get("chatgpt-account-id")).toBe("chatgpt-auth_a");
      expect(JSON.stringify(captured.provider)).not.toContain("refresh-secret");
      expect(JSON.stringify([...(seen[0]?.headers ?? [])])).not.toContain("refresh-secret");
    }).pipe(Effect.provide(provider.layer));
  });

  it.effect("rejects a request whose credentials carry no ChatGPT account id", () =>
    Effect.gen(function* () {
      const seen = stubTransport(() => new Response("{}"));

      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      const { rejection } = yield* Effect.flip(adapterFetch());

      expect(rejection).toBeInstanceOf(Error);
      expect(String(rejection)).not.toContain("access-auth_a");
      expect(seen).toHaveLength(0);
    }).pipe(
      Effect.provide(
        providerStub({ credentials: (id) => ({ ...credentialsFor(id), accountId: null }) }).layer,
      ),
    ),
  );

  it.effect("fails a usage-limited account over to the next account", () => {
    const provider = providerStub();

    return Effect.gen(function* () {
      const seen = stubTransport(
        byBearer({ "Bearer access-auth_a": usageLimited, "Bearer access-auth_b": completedStream }),
      );

      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      const response = yield* adapterFetch();

      expect(provider.limited).toStrictEqual([
        { accountId: "auth_a", until: new Date(RESET_AT * 1000) },
      ]);
      expect(seen[1]?.headers.get("authorization")).toBe("Bearer access-auth_b");
      expect(seen[1]?.headers.get("chatgpt-account-id")).toBe("chatgpt-auth_b");
      expect(yield* Effect.promise(() => response.json())).toStrictEqual({
        id: "resp_b",
        output: [],
      });
    }).pipe(Effect.provide(provider.layer));
  });

  it.effect("fails over when a non-streaming stream folds into a usage-limit failure", () => {
    const provider = providerStub();

    return Effect.gen(function* () {
      const seen = stubTransport(
        byBearer({
          "Bearer access-auth_a": () =>
            new Response(
              'data: {"type":"error","error":{"type":"usage_limit_reached","message":"Limit hit"}}\n\n',
              { headers: { "content-type": "text/event-stream" } },
            ),
          "Bearer access-auth_b": completedStream,
        }),
      );

      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      const response = yield* adapterFetch();

      expect(provider.limited.map(({ accountId }) => accountId)).toStrictEqual(["auth_a"]);
      expect(seen[1]?.headers.get("authorization")).toBe("Bearer access-auth_b");
      expect(response.status).toBe(200);
    }).pipe(Effect.provide(provider.layer));
  });

  it.effect("rejects with the transport's AbortError", () =>
    Effect.gen(function* () {
      stubTransport(() => {
        throw new DOMException("The operation was aborted.", "AbortError");
      });

      yield* createCodex(CredentialOwner.User({ userId: "usr_1" }));

      const { rejection } = yield* Effect.flip(adapterFetch());

      expect(rejection).toBeInstanceOf(Error);
      expect(rejection).toHaveProperty("name", "AbortError");
    }).pipe(Effect.provide(providerStub().layer)),
  );

  it.effect("keeps every request of one adapter on one generated affinity key", () =>
    Effect.gen(function* () {
      const bindings = "reintersect::{model-account}::usr_affinity::OpenAICodex::*";

      stubTransport(() => new Response("{}"));

      yield* createCodex(CredentialOwner.User({ userId: "usr_affinity" }));
      yield* adapterFetch();
      yield* adapterFetch();

      const first = yield* runRedisCommand((client) => client.keys(bindings));

      yield* createCodex(CredentialOwner.User({ userId: "usr_affinity" }));
      yield* adapterFetch();

      const both = yield* runRedisCommand((client) => client.keys(bindings));

      expect(first).toHaveLength(1);
      expect(first[0]).toMatch(/::adapter:[a-z0-9]+$/);
      expect(both).toHaveLength(2);
    }).pipe(Effect.provide(Layer.merge(providerStub().layer, RedisTestLayer))),
  );

  it.effect("binds the conversation and keeps its cookies per account", () =>
    Effect.gen(function* () {
      stubTransport(
        () =>
          new Response("{}", {
            headers: [["set-cookie", "__oailb=lb-1; Path=/; Max-Age=3600"]],
          }),
      );

      yield* createCodex(CredentialOwner.User({ userId: "usr_session" }), { sessionId: "chat-1" });
      yield* adapterFetch();

      const bound = yield* runRedisCommand((client) =>
        client.get("reintersect::{model-account}::usr_session::OpenAICodex::chat-1"),
      );
      const jar = yield* runRedisCommand((client) =>
        client.exists("reintersect::codex::cookies::{chat-1}::auth_a"),
      );

      expect(bound).toBe("auth_a");
      expect(jar).toBe(1);
    }).pipe(Effect.provide(Layer.merge(providerStub().layer, RedisTestLayer))),
  );
});
