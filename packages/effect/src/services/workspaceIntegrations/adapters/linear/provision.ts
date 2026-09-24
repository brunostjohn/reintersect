import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { integrationToolkitSlug, REINTERSECT_EMOJI_NAME } from "#schema/integrations";
import { AnalyticsService } from "#services/analytics/index";
import { dbFailure } from "#services/integrations/failures";
import {
  createLinearEmoji,
  readLinearEmoji,
} from "#services/workspaceIntegrations/adapters/linear/emoji";
import { reintersectEmojiImageUrl } from "#services/workspaceIntegrations/emojiAsset";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const EMPTY_METADATA: WorkspaceIntegrationMetadataPayload = {};

type LinearEmojiOutcome = "created" | "already_present" | "failed";

export type LinearEmojiSource = "connect" | "settings";

interface StoreEmojiIdOptions {
  readonly emojiId: string;
  readonly integrationId: string;
}

const storeEmojiId = Effect.fn("workspaceIntegrations.linear.storeEmojiId")(function* ({
  emojiId,
  integrationId,
}: StoreEmojiIdOptions) {
  const db = yield* PrismaService;

  const row = yield* db.workspaceIntegration
    .findUnique({ where: { id: integrationId }, select: { metadata: true } })
    .pipe(Effect.mapError(dbFailure));
  const provisionedAt = yield* Clock.currentTimeMillis;
  const metadata = row?.metadata ?? EMPTY_METADATA;

  yield* db.workspaceIntegration
    .update({
      where: { id: integrationId },
      data: {
        metadata: {
          ...metadata,
          linear: {
            ...metadata.linear,
            emojiId,
            emojiProvisionedAt: new Date(provisionedAt).toISOString(),
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure));
});

interface ResolveEmojiOptions {
  readonly accessToken: string;
  readonly integrationId: string;
}

const resolveEmoji = Effect.fn("workspaceIntegrations.linear.resolveEmoji")(function* ({
  accessToken,
  integrationId,
}: ResolveEmojiOptions) {
  const existing = yield* readLinearEmoji({ accessToken, name: REINTERSECT_EMOJI_NAME });

  const emoji = yield* Option.match(existing, {
    onNone: () =>
      reintersectEmojiImageUrl.pipe(
        Effect.flatMap((url) =>
          createLinearEmoji({ accessToken, name: REINTERSECT_EMOJI_NAME, url }),
        ),
      ),
    onSome: Effect.succeed,
  });

  yield* storeEmojiId({ emojiId: emoji.id, integrationId });

  return Option.isNone(existing) ? ("created" as const) : ("already_present" as const);
});

interface CaptureEmojiOutcomeOptions {
  readonly memberId: string;
  readonly orgId: string;
  readonly outcome: LinearEmojiOutcome;
  readonly source: LinearEmojiSource;
}

const captureEmojiOutcome = Effect.fn("workspaceIntegrations.linear.captureEmojiOutcome")(
  function* ({ memberId, orgId, outcome, source }: CaptureEmojiOutcomeOptions) {
    const analytics = yield* AnalyticsService;
    const db = yield* PrismaService;

    const member = yield* db.member
      .findUnique({ where: { id: memberId }, select: { userId: true } })
      .pipe(Effect.map(Option.fromNullable));

    yield* Option.match(member, {
      onNone: () => Effect.void,
      onSome: ({ userId }) =>
        analytics.forSubject({ memberId, orgId, userId }).capture("integration_emoji_provisioned", {
          toolkit_slug: integrationToolkitSlug("Linear"),
          scope: "workspace",
          outcome,
          source,
        }),
    });
  },
);

export interface ProvisionLinearEmojiOptions {
  readonly accessToken: string;
  readonly integrationId: string;
  readonly memberId: string;
  readonly orgId: string;
  readonly source: LinearEmojiSource;
}

export const provisionLinearEmoji = Effect.fn("workspaceIntegrations.linear.provisionEmoji")(
  function* ({ accessToken, integrationId, memberId, orgId, source }: ProvisionLinearEmojiOptions) {
    const outcome = yield* resolveEmoji({ accessToken, integrationId }).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Could not provision the Linear custom emoji", {
          integrationId,
          organizationId: orgId,
          error,
        }).pipe(Effect.as("failed" as const)),
      ),
    );

    yield* captureEmojiOutcome({ memberId, orgId, outcome, source }).pipe(
      logAndIgnoreFailure({ label: "workspaceIntegrations.linear.captureEmojiOutcome" }),
    );

    return { present: outcome !== "failed", outcome };
  },
);
