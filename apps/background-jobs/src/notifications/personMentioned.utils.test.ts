import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";
import {
  buildPersonMentionPrompt,
  renderRecipientMentionSource,
  summarizePersonMention,
} from "#notifications/personMentioned.utils";

/**
 * Both summary tests take a fallback branch before any model call, so the
 * client only has to satisfy the context. It is built with a literal key
 * instead of `OpenRouterLive` on purpose: the config-unavailable test runs on
 * an empty `ConfigProvider`, and reading `AI_KEY` would fail layer
 * construction rather than the `Config.string` call the test is asserting on.
 */
const OpenRouterStub = OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
  Layer.provide(FetchHttpClient.layer),
);

const person = (id: string, firstName: string) => ({
  id,
  organizationId: "org-1",
  userId: `user-${id}`,
  user: { firstName, lastName: null },
});

describe("summarizePersonMention", () => {
  it.effect("marks only mention nodes whose member ID matches the recipient", () =>
    Effect.gen(function* () {
      const sourceText = yield* renderRecipientMentionSource(
        "comment",
        {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Typed @Sam stays plain. " },
                { type: "mention", attrs: { id: "recipient", text: "Sam", itemType: "person" } },
                { type: "text", text: " meet " },
                { type: "mention", attrs: { id: "other", text: "Sam", itemType: "person" } },
                { type: "text", text: " and " },
                {
                  type: "mention",
                  attrs: { id: "other-long", text: "Sam Smith", itemType: "person" },
                },
              ],
            },
          ],
        },
        person("recipient", "Sam"),
      );
      const prompt = buildPersonMentionPrompt({
        actorName: "Austin Powers",
        recipientName: "Sam",
        sourceText,
        sourceType: "comment",
        location: "conversation: Test Post 200",
      });

      expect(prompt).toContain("This marker is authoritative");
      expect(prompt).toContain("Other @mentions are different people or content");
      expect(prompt).toContain("Typed @Sam stays plain");
      expect(prompt).toContain(
        "<recipient-mention>Sam</recipient-mention> meet @Sam and @Sam Smith",
      );
      expect(sourceText.match(/<recipient-mention>/g)).toHaveLength(1);
    }),
  );

  it.effect("falls back when AI configuration is unavailable", () =>
    summarizePersonMention({
      actor: person("actor", "Austin"),
      recipient: person("recipient", "Bruno"),
      sourceContent: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Please review the rollout sequence." }],
          },
        ],
      },
      sourceType: "post",
    }).pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      Effect.tap((summary) =>
        Effect.sync(() => {
          expect(summary).toBe("Please review the rollout sequence.");
        }),
      ),
      Effect.provide(OpenRouterStub),
    ),
  );

  it.effect("uses deterministic source context in Playwright", () =>
    summarizePersonMention({
      actor: person("actor", "Austin"),
      recipient: person("recipient", "Bruno"),
      sourceContent: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: `  ${"A".repeat(240)}  ` }] },
        ],
      },
      sourceType: "comment",
    }).pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
      Effect.tap((summary) =>
        Effect.sync(() => {
          expect(summary).toHaveLength(220);
          expect(summary.endsWith("…")).toBe(true);
        }),
      ),
      Effect.provide(OpenRouterStub),
    ),
  );
});
