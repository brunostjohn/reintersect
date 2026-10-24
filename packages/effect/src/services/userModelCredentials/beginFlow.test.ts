import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { SetupFlowSchema } from "#schema/modelSetupFlow";
import { ClaudeCodeAdapter } from "#services/userModelCredentials/adapters/claudeCode/adapter";
import { CodexAdapter } from "#services/userModelCredentials/adapters/codex/adapter";
import { startFlow } from "#services/userModelCredentials/beginFlow";
import { RedisTestLayer } from "#testFixtures/redis";
import { CredentialOwner } from "#types/modelAuth";

const TestLayer = Layer.merge(RedisTestLayer, FetchHttpClient.layer);

const USER_ID = "user_01JQZX9K2M4N6P8R";

describe("startFlow", () => {
  it.effect("reports Claude Code's paste flow as landing on a provider page", () =>
    Effect.gen(function* () {
      const flow = yield* startFlow({
        provider: "AnthropicClaudeCode",
        userId: USER_ID,
        owner: CredentialOwner.User({ userId: USER_ID }),
        adapter: ClaudeCodeAdapter,
        preferredFlow: undefined,
      });

      expect(flow._tag).toBe("Paste");
      expect(flow._tag === "Paste" && flow.callback).toBe("ProviderPage");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reports Codex's paste fallback as landing on a dead loopback", () =>
    Effect.gen(function* () {
      const flow = yield* startFlow({
        provider: "OpenAICodex",
        userId: USER_ID,
        owner: CredentialOwner.User({ userId: USER_ID }),
        adapter: CodexAdapter,
        preferredFlow: "Paste",
      });

      expect(flow._tag).toBe("Paste");
      expect(flow._tag === "Paste" && flow.callback).toBe("DeadLoopback");
    }).pipe(Effect.provide(TestLayer)),
  );

  it("refuses a paste flow with no callback, so the dashboard cannot be handed one", () => {
    expect(() =>
      Schema.decodeUnknownSync(SetupFlowSchema)({
        _tag: "Paste",
        authoriseUrl: "https://example.test/oauth/authorize",
      }),
    ).toThrow();
  });
});
