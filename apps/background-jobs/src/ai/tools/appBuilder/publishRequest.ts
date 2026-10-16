import type {
  ProposeAppPublishFailureReason,
  ProposeAppPublishOutput,
} from "@reintersect/database/agentTranscript";
import type { ProposeAppPublishOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AnalyticsService,
  appAccessCategories,
  isAdminRole,
  storedAppAccessGrants,
  widenedAppAccess,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { AppPublishScheduling } from "./publishScheduling";
import { loadOwnedVersion, publishReviewUrl } from "./versions";

const failed = (reason: ProposeAppPublishFailureReason) =>
  ({ status: "failed", reason }) satisfies ProposeAppPublishOutput;

interface AnnounceRequestOptions {
  readonly requestId: string;
  readonly actorId: string;
  readonly superseded: ReadonlyArray<string>;
}

const announceRequest = Effect.fn("ai.appBuilder.announceRequest")(function* ({
  requestId,
  actorId,
  superseded,
}: AnnounceRequestOptions) {
  const scheduling = yield* Effect.serviceOption(AppPublishScheduling);

  yield* Option.match(scheduling, {
    onNone: () =>
      Effect.logWarning("Dropped publish request notifications without a scheduler", {
        requestId,
      }),
    onSome: ({ notifyAdmins, clearSuperseded }) =>
      Effect.all([notifyAdmins({ requestId, actorId }), clearSuperseded(superseded)], {
        discard: true,
      }),
  });
});

export const proposeAppPublish = Effect.fn("ai.appBuilder.proposePublish")(function* ({
  user,
  appId,
  versionId,
  conversationId,
}: ProposeAppPublishOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const owned = yield* loadOwnedVersion({ user, appId, versionId });

  if (Option.isNone(owned)) return failed("not-found");

  const version = owned.value;

  if (version.status !== "Preview") return failed("not-preview");
  if (version.app.hosting === "Hosted" && version.bundleSha === null) return failed("no-bundle");

  const published = yield* db.appVersion.findFirst({
    where: { appId, status: "Published" },
    orderBy: { number: "desc" },
    select: { manifest: true, manifestHash: true, bundleSha: true },
  });
  const unchanged =
    published !== null &&
    published.manifestHash === version.manifestHash &&
    published.bundleSha === version.bundleSha;

  if (unchanged) return failed("already-published");

  const requested = storedAppAccessGrants(version.manifest);
  const widened = Option.match(Option.fromNullable(published), {
    onNone: () => requested,
    onSome: ({ manifest }) => widenedAppAccess(storedAppAccessGrants(manifest), requested),
  });
  const member = yield* db.member.findUniqueOrThrow({
    where: { id: user.memberId },
    select: { role: true },
  });
  const requesterIsAdmin = isAdminRole(member.role);
  const { request, created, superseded } = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "App" WHERE "id" = ${appId} FOR UPDATE`);

      const pending = yield* db.appPublishRequest.findFirst({
        where: { appId, versionId, status: "Pending" },
        select: { id: true },
      });

      if (pending !== null) return { request: pending, created: false, superseded: [] };

      const older = yield* db.appPublishRequest.findMany({
        where: { appId, status: "Pending" },
        select: { id: true },
      });
      const supersededIds = Array.map(older, ({ id }) => id);

      yield* db.appPublishRequest.updateMany({
        where: { id: { in: supersededIds } },
        data: { status: "Superseded" },
      });

      const inserted = yield* db.appPublishRequest.create({
        data: {
          appId,
          versionId,
          organizationId: user.orgId,
          requestedByMemberId: user.memberId,
          conversationId,
        },
        select: { id: true },
      });

      return { request: inserted, created: true, superseded: supersededIds };
    }),
  );

  yield* Effect.when(
    Effect.all(
      [
        announceRequest({ requestId: request.id, actorId: user.memberId, superseded }),
        analytics
          .forSubject({ userId: user.userId, memberId: user.memberId, orgId: user.orgId })
          .capture("app_publish_proposed", {
            app_id: appId,
            request_id: request.id,
            version_id: versionId,
            version_number: version.number,
            access_widened: widened.length > 0,
            first_publish: published === null,
            requester_is_admin: requesterIsAdmin,
            $insert_id: `app-publish-proposed-${request.id}`,
          }),
      ],
      { discard: true },
    ).pipe(
      logAndIgnoreFailure({
        label: "Could not announce the publish request",
        context: { requestId: request.id },
      }),
    ),
    () => created,
  );

  return {
    status: "proposed",
    requestId: request.id,
    appId,
    appName: version.app.name,
    versionId,
    versionNumber: version.number,
    reviewUrl: publishReviewUrl(request.id),
    reviewer: requesterIsAdmin ? "you" : "admins",
    firstPublish: published === null,
    accessChanges: appAccessCategories(widened),
  } satisfies ProposeAppPublishOutput;
});
