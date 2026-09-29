import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { OAUTH_BETA } from "#ai/adapters/claudeCode/constants";
import { ClaudeCodeAdapter } from "#services/userModelCredentials/adapters/claudeCode/adapter";

const SPECIFICS: SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: null,
  email: "someone@example.com",
  deviceId: "f".repeat(64),
};

describe.each([
  { id: "claude-opus-5-5", displayName: "Claude Opus 5.5", createdAt: "2026-09-22T00:00:00Z" },
  { id: "claude-sonnet-5-5", displayName: "Claude Sonnet 5.5", createdAt: "2026-09-28T00:00:00Z" },
])("ClaudeCodeAdapter.listModels: $id", ({ id, displayName, createdAt }) => {
  it.effect("discovers the model and preserves every advertised capability", () =>
    Effect.gen(function* () {
      const models = yield* ClaudeCodeAdapter.listModels(SPECIFICS);

      expect(models).toEqual([
        {
          provider: "AnthropicClaudeCode",
          id,
          displayName,
          createdAt,
          contextWindow: 1_000_000,
          maxOutputTokens: 128_000,
          inputModalities: ["text", "image", "pdf"],
          reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
        },
      ]);
    }).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.sync(() => {
            expect(request.url).toBe("https://api.anthropic.com/v1/models?limit=1000");
            expect(request.headers).toMatchObject({
              authorization: "Bearer access-1",
              "anthropic-beta": OAUTH_BETA,
              "user-agent": "claude-cli/2.1.284 (external, sdk-cli)",
            });

            return HttpClientResponse.fromWeb(
              request,
              new Response(
                JSON.stringify({
                  data: [
                    {
                      id,
                      display_name: displayName,
                      created_at: createdAt,
                      max_input_tokens: 1_000_000,
                      max_tokens: 128_000,
                      capabilities: {
                        image_input: { supported: true },
                        pdf_input: { supported: true },
                        effort: {
                          low: { supported: true },
                          medium: { supported: true },
                          high: { supported: true },
                          xhigh: { supported: true },
                          max: { supported: true },
                        },
                      },
                    },
                    { id: "unrelated-model", display_name: "Unrelated model" },
                  ],
                }),
                { headers: { "content-type": "application/json" } },
              ),
            );
          }),
        ),
      ),
    ),
  );
});
