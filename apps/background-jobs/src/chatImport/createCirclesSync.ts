import type { CircleOwner } from "#chatImport/createCirclesOwner";
import type { CircleVisibility } from "#chatImport/createCirclesSlugs";
import type { ChatImportProvider } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  evictMeilisearchTokens,
  MeilisearchService,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect } from "effect";
import { loadCircleDocument } from "#jobs/meilisearch/circleDocuments";

const CIRCLE_DOCUMENT_CONCURRENCY = 8;

export interface CircleChunkContext {
  readonly importId: string;
  readonly orgId: string;
  readonly provider: ChatImportProvider;
  readonly owner: CircleOwner;
}

export interface CreatedCircle {
  readonly teamId: string;
  readonly name: string;
  readonly slug: string;
  readonly visibility: CircleVisibility;
}

interface SyncCreatedCirclesOptions extends CircleChunkContext {
  readonly circles: ReadonlyArray<CreatedCircle>;
}

export const syncCreatedCircles = Effect.fn("chatImport.syncCreatedCircles")(function* ({
  importId,
  orgId,
  owner,
  circles,
}: SyncCreatedCirclesOptions) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;
  const analytics = yield* AnalyticsService;

  const session = analytics.forSubject({ memberId: owner.id, orgId, userId: owner.userId });

  yield* Effect.forEach(circles, ({ teamId }) => loadCircleDocument(teamId), {
    concurrency: CIRCLE_DOCUMENT_CONCURRENCY,
  }).pipe(
    Effect.map(Array.getSomes),
    Effect.flatMap((documents) => meilisearch.circles.addDocuments(documents)),
    Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)),
    logAndIgnoreFailure({
      label: "Failed to index imported Slack circles",
      context: { importId, circles: circles.length },
    }),
  );
  yield* Effect.if(
    Array.some(circles, ({ visibility }) => visibility === "public"),
    {
      onTrue: () =>
        db.member
          .findMany({
            where: { organizationId: orgId, deactivated: false },
            select: { id: true },
          })
          .pipe(Effect.map(Array.map(({ id }) => id))),
      onFalse: () => Effect.succeed(Array.empty<string>()),
    },
  ).pipe(
    Effect.flatMap((memberIds) => evictMeilisearchTokens(Array.append(memberIds, owner.id))),
    logAndIgnoreFailure({
      label: "Failed to invalidate search tokens for imported Slack circles",
      context: { importId, circles: circles.length },
    }),
  );
  yield* Effect.forEach(
    circles,
    ({ teamId, name, slug, visibility }) =>
      session.groupIdentify("team", teamId, { name, organization_id: orgId, slug, visibility }),
    { discard: true },
  );
});

interface CaptureCreatedCirclesOptions {
  readonly orgId: string;
  readonly provider: ChatImportProvider;
  readonly owner: CircleOwner;
  readonly circles: ReadonlyArray<CreatedCircle>;
  readonly createdAt: Date;
}

export const captureCreatedCircles = Effect.fn("chatImport.captureCreatedCircles")(function* ({
  orgId,
  provider,
  owner,
  circles,
  createdAt,
}: CaptureCreatedCirclesOptions) {
  const analytics = yield* AnalyticsService;

  yield* Effect.forEach(
    circles,
    ({ teamId, visibility }) =>
      analytics
        .forSubject({ memberId: owner.id, orgId, userId: owner.userId, circleId: teamId })
        .capture("circle_created", {
          target_circle_id: teamId,
          circle_visibility: visibility,
          circle_external: false,
          source: "chat_import",
          provider,
          $insert_id: `chat-import-circle-created-${teamId}`,
          $set_once: { first_circle_created_at: createdAt },
        }),
    { discard: true },
  );
});
