import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Effect, Layer } from "effect";
import { provisionLinearEmoji } from "#services/workspaceIntegrations/adapters/linear/provision";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";
import { PosthogTest } from "#testFixtures/posthog";

const EMOJI = {
  id: "emoji-1",
  name: "reintersect",
  url: "https://uploads.linear.app/emoji/reintersect.png",
};

const OPTIONS = {
  accessToken: "lin_app_token",
  integrationId: "workspace-integration-linear",
  memberId: "member-bruno",
  orgId: "organization-reintersect",
  source: "connect",
} as const;

interface UpdateCall {
  readonly where: { readonly id: string };
  readonly data: { readonly metadata: WorkspaceIntegrationMetadataPayload };
}

const prismaStub = (metadata: WorkspaceIntegrationMetadataPayload | null, calls: UpdateCall[]) =>
  Layer.succeed(PrismaService, {
    member: { findUnique: () => Effect.succeed({ userId: "user-bruno" }) },
    workspaceIntegration: {
      findUnique: () => Effect.succeed(metadata === null ? null : { metadata }),
      update: (call: UpdateCall) => {
        calls.push(call);

        return Effect.succeed({ id: call.where.id });
      },
    },
  } as never);

const inProduction = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["APP_STAGE", "production"]])),
);

const capturedOutcome = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return events.find(({ event }) => event === "integration_emoji_provisioned");
});

describe("provisionLinearEmoji", () => {
  it.effect("creates the emoji from the served dashboard asset and stores its id", () => {
    const calls: UpdateCall[] = [];
    const sent: Array<RecordedHttpRequest<{ readonly variables?: Record<string, string> }>> = [];

    return Effect.gen(function* () {
      const result = yield* provisionLinearEmoji(OPTIONS);

      expect(result).toStrictEqual({ present: true, outcome: "created" });
      expect(sent[1]?.body.variables).toStrictEqual({
        name: "reintersect",
        url: "https://app.reintersect.com/brand/reintersect-emoji.png",
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.data.metadata).toStrictEqual({
        linear: { emojiId: "emoji-1", emojiProvisionedAt: "1970-01-01T00:00:00.000Z" },
      });
      expect(yield* capturedOutcome).toMatchObject({
        distinctId: "user-bruno",
        properties: expect.objectContaining({
          toolkit_slug: "linear",
          scope: "workspace",
          outcome: "created",
          source: "connect",
        }),
      });
    }).pipe(
      inProduction,
      Effect.provide(
        Layer.mergeAll(
          prismaStub(null, calls),
          AnalyticsTestLayer,
          recordingHttpClient({
            sent,
            reply: (_request, attempt) =>
              attempt === 0
                ? jsonResponse({ data: { emojis: { nodes: [] } } })
                : jsonResponse({ data: { emojiCreate: { success: true, emoji: EMOJI } } }),
          }),
        ),
      ),
    );
  });

  it.effect("keeps a stored Linear cooldown when it records the emoji", () => {
    const calls: UpdateCall[] = [];

    return Effect.gen(function* () {
      const result = yield* provisionLinearEmoji(OPTIONS);

      expect(result).toStrictEqual({ present: true, outcome: "created" });
      expect(calls[0]?.data.metadata).toStrictEqual({
        linear: {
          emojiId: "emoji-1",
          emojiProvisionedAt: "1970-01-01T00:00:00.000Z",
          rateLimitedUntil: "2026-09-22T21:00:00.000Z",
        },
      });
    }).pipe(
      inProduction,
      Effect.provide(
        Layer.mergeAll(
          prismaStub(
            {
              linear: {
                emojiId: null,
                emojiProvisionedAt: null,
                rateLimitedUntil: "2026-09-22T21:00:00.000Z",
              },
            },
            calls,
          ),
          AnalyticsTestLayer,
          recordingHttpClient({
            sent: [],
            reply: (_request, attempt) =>
              attempt === 0
                ? jsonResponse({ data: { emojis: { nodes: [] } } })
                : jsonResponse({ data: { emojiCreate: { success: true, emoji: EMOJI } } }),
          }),
        ),
      ),
    );
  });

  it.effect("leaves an existing emoji alone and keeps the other providers' metadata", () => {
    const calls: UpdateCall[] = [];

    return Effect.gen(function* () {
      const result = yield* provisionLinearEmoji({ ...OPTIONS, source: "settings" });

      expect(result).toStrictEqual({ present: true, outcome: "already_present" });
      expect(calls[0]?.data.metadata).toStrictEqual({
        github: { repositorySelection: "all", targetType: "Organization" },
        linear: { emojiId: "emoji-1", emojiProvisionedAt: "1970-01-01T00:00:00.000Z" },
      });
      expect(yield* capturedOutcome).toMatchObject({
        properties: expect.objectContaining({ outcome: "already_present", source: "settings" }),
      });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prismaStub({ github: { repositorySelection: "all", targetType: "Organization" } }, calls),
          AnalyticsTestLayer,
          recordingHttpClient({
            sent: [],
            reply: () => jsonResponse({ data: { emojis: { nodes: [EMOJI] } } }),
          }),
        ),
      ),
    );
  });

  it.effect("reports a failed outcome without failing when Linear refuses", () => {
    const calls: UpdateCall[] = [];

    return Effect.gen(function* () {
      const result = yield* provisionLinearEmoji(OPTIONS);

      expect(result).toStrictEqual({ present: false, outcome: "failed" });
      expect(calls).toHaveLength(0);
      expect(yield* capturedOutcome).toMatchObject({
        properties: expect.objectContaining({ outcome: "failed", source: "connect" }),
      });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prismaStub(null, calls),
          AnalyticsTestLayer,
          recordingHttpClient({
            sent: [],
            reply: () => jsonResponse({ data: null, errors: [{ message: "Access denied" }] }),
          }),
        ),
      ),
    );
  });

  it.effect("keeps the provisioned outcome when analytics delivery fails", () => {
    const calls: UpdateCall[] = [];

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      const result = yield* provisionLinearEmoji(OPTIONS);

      expect(result).toStrictEqual({ present: true, outcome: "created" });
      expect(calls).toHaveLength(1);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          prismaStub(null, calls),
          AnalyticsTestLayer,
          recordingHttpClient({
            sent: [],
            reply: (_request, attempt) =>
              attempt === 0
                ? jsonResponse({ data: { emojis: { nodes: [] } } })
                : jsonResponse({ data: { emojiCreate: { success: true, emoji: EMOJI } } }),
          }),
        ),
      ),
    );
  });
});
