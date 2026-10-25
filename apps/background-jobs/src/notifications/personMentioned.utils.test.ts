import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { ConfigProvider, Effect, HashMap, Layer, Redacted } from "effect";
import { CUSTOM_EMOJI_LEGEND_GUIDANCE } from "#emoji/legendForTexts";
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

const TestLayer = Layer.mergeAll(
  OpenRouterStub,
  AiObservabilityTestLayer,
  Layer.succeed(PrismaService, {
    teamMessageBoardPost: { findFirst: () => Effect.succeed(null) },
    teamMessageBoardPostComment: { findFirst: () => Effect.succeed(null) },
    voiceMemo: { findMany: () => Effect.succeed([]) },
  } as never),
);

const person = (id: string, firstName: string) => ({ id, user: { firstName, lastName: null } });

const AUTHOR = { authorName: "Austin", distinctId: "user-actor", organizationId: "org-1" };

describe("buildPersonMentionPrompt", () => {
  const input = {
    actorName: "Austin Powers",
    recipientName: "Sam",
    sourceText: "<recipient-mention>Sam</recipient-mention> :shipitnow: please",
    sourceType: "comment" as const,
    location: "",
  };

  it("renders no legend block when the legend is empty", () => {
    expect(buildPersonMentionPrompt({ ...input, customEmojiLegend: "" })).toBe(
      buildPersonMentionPrompt(input),
    );
    expect(buildPersonMentionPrompt(input).endsWith("</source>")).toBe(true);
  });

  it("appends the custom emoji legend after the source", () => {
    const legend = ":shipitnow: - ready to release (custom emoji)";

    expect(buildPersonMentionPrompt({ ...input, customEmojiLegend: legend })).toBe(
      `${buildPersonMentionPrompt(input)}\n<custom-emoji>\n${legend}\n${CUSTOM_EMOJI_LEGEND_GUIDANCE}\n</custom-emoji>\n`,
    );
  });
});

describe("summarizePersonMention", () => {
  it.effect("marks only mention nodes whose member ID matches the recipient", () =>
    Effect.gen(function* () {
      const sourceText = yield* renderRecipientMentionSource({
        sourceType: "comment",
        sourceContent: {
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
        recipient: person("recipient", "Sam"),
        voiceMemos: HashMap.empty(),
      });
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

  it.effect("falls back when AI configuration is unavailable and records the failed trace", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const summary = yield* summarizePersonMention({
        ...AUTHOR,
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
        postId: "post-1",
        team: { id: "team-1", name: "Engineering" },
      }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

      const [trace] = yield* posthog.getCapturedEvents;

      expect(summary).toBe("Please review the rollout sequence.");
      expect(trace).toMatchObject({
        distinctId: "user-actor",
        event: "$ai_trace",
        groups: { organization: "org-1", team: "team-1" },
        properties: {
          $ai_session_id: "post-1",
          $ai_span_name: "person_mentioned_notification",
          $ai_error: { tag: "ConfigError" },
          outcome: "failed",
          feature: "notification_copy",
          notification: "person-mentioned",
          source_type: "post",
          post_id: "post-1",
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("uses deterministic source context in Playwright", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const summary = yield* summarizePersonMention({
        ...AUTHOR,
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
      );

      expect(summary).toHaveLength(220);
      expect(summary.endsWith("…")).toBe(true);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("falls back to the memo's length, never the agent marker, for a voice memo", () =>
    Effect.gen(function* () {
      const summary = yield* summarizePersonMention({
        ...AUTHOR,
        recipient: person("recipient", "Bruno"),
        sourceContent: {
          type: "doc",
          content: [
            {
              type: "voiceMemo",
              attrs: {
                id: "upload-memo",
                durationMs: 102_000,
                peaks: [],
                mimeType: "audio/webm",
                size: 1,
              },
            },
          ],
        },
        sourceType: "comment",
      }).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
      );

      expect(summary).toBe("Voice memo (1:42)");
    }).pipe(Effect.provide(TestLayer)),
  );
});
