import type { LocalModelCredentials } from "@reintersect/database/localModelCredentials";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Layer, Option, Ref, Runtime } from "effect";
import { LocalModelCredentialsStaleError } from "#errors/index";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { makeLocalUserModelCredentials } from "#services/userModelCredentials/local";

const FAR_FUTURE = new Date("2099-01-01T00:00:00.000Z");
const ALREADY_EXPIRED = new Date(0);

const claudeCode = (expiresAt: Date) => ({
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt,
  accountId: null,
  email: null,
  deviceId: "a".repeat(64),
});

const codex = (expiresAt: Date) => ({
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: "codex-id",
  expiresAt,
  accountId: "acct-local",
  email: "local@example.test",
  scope: null,
  tokenType: "Bearer" as const,
});

const credentials = (expiresAt: Date): LocalModelCredentials => ({
  claudeCode: Option.some(claudeCode(expiresAt)),
  codex: Option.some(codex(expiresAt)),
  sources: { claudeCode: "keychain", codex: "file" },
});

const EMPTY: LocalModelCredentials = {
  claudeCode: Option.none(),
  codex: Option.none(),
  sources: { claudeCode: "absent", codex: "absent" },
};

const ANTHROPIC_MODELS = {
  data: [{ id: "claude-opus-4-5", display_name: "Claude Opus 4.5" }],
};

interface StubClientOptions {
  readonly calls: Ref.Ref<readonly string[]>;
  readonly body?: unknown;
}

const stubHttpClient = ({ calls, body }: StubClientOptions) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) =>
      Ref.update(calls, (seen) => [...seen, request.url]).pipe(
        Effect.as(
          HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body ?? ANTHROPIC_MODELS), {
              headers: { "content-type": "application/json" },
            }),
          ),
        ),
      ),
    ),
  );

describe("makeLocalUserModelCredentials", () => {
  it.effect("returns the machine credentials with a local id for any user", () =>
    Effect.gen(function* () {
      const provider = yield* UserModelCredentialsProvider;

      const claude = yield* provider.getCredentials({
        userId: "local-eval",
        credentialsType: "AnthropicClaudeCode",
      });

      const openai = yield* provider.getCredentials({
        userId: "someone-else",
        credentialsType: "OpenAICodex",
      });

      expect(Option.getOrThrow(claude)).toMatchObject({
        type: "AnthropicClaudeCode",
        id: "local:AnthropicClaudeCode",
        refreshToken: "claude-refresh",
        deviceId: "a".repeat(64),
      });
      expect(Option.getOrThrow(openai)).toMatchObject({
        type: "OpenAICodex",
        id: "local:OpenAICodex",
        email: "local@example.test",
        tokenType: "Bearer",
      });
    }).pipe(
      Effect.provide(
        makeLocalUserModelCredentials({
          read: () => Promise.resolve(credentials(FAR_FUTURE)),
        }).layer.pipe(Layer.provide(FetchHttpClient.layer)),
      ),
    ),
  );

  it.effect("returns none when the machine has no credentials for the provider", () =>
    Effect.gen(function* () {
      const provider = yield* UserModelCredentialsProvider;

      const claude = yield* provider.getCredentials({
        userId: "local-eval",
        credentialsType: "AnthropicClaudeCode",
      });

      expect(Option.isNone(claude)).toBe(true);
    }).pipe(
      Effect.provide(
        makeLocalUserModelCredentials({ read: () => Promise.resolve(EMPTY) }).layer.pipe(
          Layer.provide(FetchHttpClient.layer),
        ),
      ),
    ),
  );

  it.effect("re-reads the source once when the stored copy is stale", () =>
    Effect.gen(function* () {
      const reads = yield* Ref.make(0);
      const runtime = yield* Effect.runtime();

      const layer = makeLocalUserModelCredentials({
        read: () =>
          Runtime.runPromise(runtime)(
            Ref.updateAndGet(reads, (count) => count + 1).pipe(
              Effect.map((count) => credentials(count === 1 ? ALREADY_EXPIRED : FAR_FUTURE)),
            ),
          ),
      }).layer.pipe(Layer.provide(FetchHttpClient.layer));

      const resolved = yield* Effect.gen(function* () {
        const provider = yield* UserModelCredentialsProvider;

        return yield* provider.getCredentials({
          userId: "local-eval",
          credentialsType: "OpenAICodex",
        });
      }).pipe(Effect.provide(layer));

      expect(yield* Ref.get(reads)).toBe(2);
      expect(Option.getOrThrow(resolved).expiresAt).toStrictEqual(FAR_FUTURE);
    }),
  );

  it.effect("reports stale local credentials when the re-read is still expired", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<readonly string[]>([]);

      const exit = yield* Effect.gen(function* () {
        const provider = yield* UserModelCredentialsProvider;

        return yield* provider.getCredentials({
          userId: "local-eval",
          credentialsType: "AnthropicClaudeCode",
        });
      }).pipe(
        Effect.provide(
          makeLocalUserModelCredentials({
            read: () => Promise.resolve(credentials(ALREADY_EXPIRED)),
          }).layer.pipe(Layer.provide(stubHttpClient({ calls }))),
        ),
        Effect.exit,
      );

      const failure = Exit.isFailure(exit)
        ? Cause.failureOption(exit.cause)
        : Option.none<unknown>();

      expect(Option.getOrThrow(failure)).toBeInstanceOf(LocalModelCredentialsStaleError);
      expect((Option.getOrThrow(failure) as LocalModelCredentialsStaleError).provider).toBe(
        "AnthropicClaudeCode",
      );
      expect(yield* Ref.get(calls)).toStrictEqual([]);
    }),
  );

  it.effect("lists models once per provider and serves the memoised list afterwards", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make<readonly string[]>([]);

      const listed = yield* Effect.gen(function* () {
        const provider = yield* UserModelCredentialsProvider;

        const first = yield* provider.listModels("AnthropicClaudeCode", claudeCode(FAR_FUTURE));
        const second = yield* provider.listModels("AnthropicClaudeCode", claudeCode(FAR_FUTURE));

        return { first, second };
      }).pipe(
        Effect.provide(
          makeLocalUserModelCredentials({
            read: () => Promise.resolve(credentials(FAR_FUTURE)),
          }).layer.pipe(Layer.provide(stubHttpClient({ calls }))),
        ),
      );

      expect(listed.first.map((model) => model.id)).toStrictEqual(["claude-opus-4-5"]);
      expect(listed.second).toStrictEqual(listed.first);
      expect(yield* Ref.get(calls)).toHaveLength(1);
    }),
  );
});

describe("describeLocalModelCredentials", () => {
  it.effect("reports the source, the expiry and the staleness of each provider", () =>
    Effect.gen(function* () {
      const described = yield* makeLocalUserModelCredentials({
        read: () => Promise.resolve(credentials(ALREADY_EXPIRED)),
      }).describe;

      expect(described).toStrictEqual({
        AnthropicClaudeCode: { source: "keychain", expiresAt: ALREADY_EXPIRED, stale: true },
        OpenAICodex: { source: "file", expiresAt: ALREADY_EXPIRED, stale: true },
      });
    }),
  );

  it.effect("reports an absent source without an expiry", () =>
    Effect.gen(function* () {
      const described = yield* makeLocalUserModelCredentials({
        read: () => Promise.resolve(EMPTY),
      }).describe;

      expect(described).toStrictEqual({
        AnthropicClaudeCode: { source: "absent", expiresAt: null, stale: false },
        OpenAICodex: { source: "absent", expiresAt: null, stale: false },
      });
    }),
  );
});

describe("the local credential read", () => {
  const countedCredentials = (reads: Ref.Ref<number>) => () =>
    Effect.runPromise(
      Ref.update(reads, (count) => count + 1).pipe(Effect.as(credentials(FAR_FUTURE))),
    );

  it.effect("reads no source while the layer is only constructed and provided", () =>
    Effect.gen(function* () {
      const reads = yield* Ref.make(0);

      const local = makeLocalUserModelCredentials({ read: countedCredentials(reads) });

      yield* Effect.void.pipe(
        Effect.provide(local.layer.pipe(Layer.provide(FetchHttpClient.layer))),
      );

      expect(yield* Ref.get(reads)).toBe(0);
    }),
  );

  it.effect("reads the source once and serves every later call from the memoised copy", () =>
    Effect.gen(function* () {
      const reads = yield* Ref.make(0);

      const local = makeLocalUserModelCredentials({ read: countedCredentials(reads) });

      yield* Effect.gen(function* () {
        const provider = yield* UserModelCredentialsProvider;

        yield* provider.getCredentials({
          userId: "local-eval",
          credentialsType: "AnthropicClaudeCode",
        });

        yield* provider.getCredentials({
          userId: "local-eval",
          credentialsType: "AnthropicClaudeCode",
        });
      }).pipe(Effect.provide(local.layer.pipe(Layer.provide(FetchHttpClient.layer))));

      expect(yield* Ref.get(reads)).toBe(1);
    }),
  );

  it.effect("shares one read between both providers and the description", () =>
    Effect.gen(function* () {
      const reads = yield* Ref.make(0);

      const local = makeLocalUserModelCredentials({ read: countedCredentials(reads) });

      yield* Effect.gen(function* () {
        const provider = yield* UserModelCredentialsProvider;

        yield* provider.getCredentials({
          userId: "local-eval",
          credentialsType: "AnthropicClaudeCode",
        });

        yield* provider.getCredentials({ userId: "local-eval", credentialsType: "OpenAICodex" });
        yield* local.describe;
      }).pipe(Effect.provide(local.layer.pipe(Layer.provide(FetchHttpClient.layer))));

      expect(yield* Ref.get(reads)).toBe(1);
    }),
  );
});
