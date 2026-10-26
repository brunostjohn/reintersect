import type { ConsentContext } from "#apps/install/types";
import type { ApproveAppPublishRequestPayload } from "./schemas";
import type { LoadedPublishRequest } from "./view";
import {
  ACTIVITY_SETTLE_RETRY_SCHEDULE,
  BackgroundJobs,
  cancelActivityRequest,
  resolveActivityRequest,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { type Cause, Clock, Effect, Option } from "effect";
import { requireConsentContext } from "#apps/install/access";
import { mergeStoredInstallConfig } from "#apps/install/config";
import { decodeStoredManifest } from "#apps/install/versions";
import { dbFailure } from "#apps/registry/access";
import {
  AppPublishFailedError,
  AppPublishRequestDecidedError,
  AppPublishRequestNotPermittedError,
} from "./errors";
import { installForWorkspace } from "./install";
import { checkRequestedRelease, publishRequestedVersion } from "./publish";
import { loadPublishRequest, publishRequestStatusOf, publishRequestView } from "./view";
import { liveWorkspaceInstall } from "./viewData";

interface DecisionOptions {
  readonly request: LoadedPublishRequest;
  readonly consent: ConsentContext;
  readonly decision: "approved" | "declined";
}

const requireDecider = Effect.fn("apps.publishRequests.requireDecider")(function* (
  requestId: string,
) {
  const consent = yield* requireConsentContext;
  const request = yield* loadPublishRequest({ requestId, consent });

  if (!consent.manager) return yield* new AppPublishRequestNotPermittedError({ requestId });

  if (request.status !== "Pending") {
    return yield* new AppPublishRequestDecidedError({
      requestId,
      status: publishRequestStatusOf(request.status),
    });
  }

  return { consent, request };
});

const claimDecision = Effect.fn("apps.publishRequests.claim")(function* ({
  request,
  consent,
  decision,
}: DecisionOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const { count } = yield* db.appPublishRequest
    .updateMany({
      where: { id: request.id, status: "Pending" },
      data: {
        status: decision === "approved" ? "Approved" : "Declined",
        decidedByMemberId: consent.current.member.id,
        decidedAt: new Date(now),
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to record the publish decision")));

  if (count === 0) {
    const stored = yield* loadPublishRequest({ requestId: request.id, consent });

    return yield* new AppPublishRequestDecidedError({
      requestId: request.id,
      status: publishRequestStatusOf(stored.status),
    });
  }

  return now;
});

const clearRequestNotifications = (requestId: string) =>
  BackgroundJobs.pipe(
    Effect.flatMap((schedule) =>
      schedule("remove-notifications", {
        payload: { deleteKey: NotificationKeys.appPublishRequest(requestId) },
        idempotencyKey: requestId,
      }),
    ),
    logAndIgnoreFailure({
      label: "Could not clear the publish request notifications",
      context: { requestId },
    }),
  );

interface SettleRequestActivityOptions {
  readonly requestId: string;
  readonly deciderId: string;
}

const settleRequestActivity = ({ requestId, deciderId }: SettleRequestActivityOptions) =>
  resolveActivityRequest({
    subject: { kind: "appPublishRequest", id: requestId },
    requestIdentity: `appPublish:${requestId}`,
    actorId: deciderId,
  }).pipe(
    Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
    logAndIgnoreFailure({
      label: "Could not settle the publish request in Activity",
      context: { requestId },
    }),
  );

const releaseClaim = Effect.fn("apps.publishRequests.releaseClaim")(
  function* (request: LoadedPublishRequest) {
    const db = yield* PrismaService;

    const superseded = yield* db.$transaction(
      Effect.gen(function* () {
        const newer = yield* db.appPublishRequest.count({
          where: {
            appId: request.app.id,
            status: "Pending",
            id: { not: request.id },
            createdAt: { gt: request.createdAt },
          },
        });

        yield* db.appPublishRequest.updateMany({
          where: { id: request.id, status: "Approved", publishedVersionId: null },
          data:
            newer > 0
              ? { status: "Superseded" }
              : { status: "Pending", decidedByMemberId: null, decidedAt: null },
        });

        return newer > 0;
      }),
    );

    yield* Effect.when(
      clearRequestNotifications(request.id).pipe(
        Effect.zipRight(
          cancelActivityRequest(`appPublish:${request.id}`).pipe(
            Effect.retry(ACTIVITY_SETTLE_RETRY_SCHEDULE),
            logAndIgnoreFailure({
              label: "Could not cancel the superseded publish request in Activity",
              context: { requestId: request.id },
            }),
          ),
        ),
      ),
      () => superseded,
    );
  },
  logAndIgnoreFailure({ label: "Could not reopen a publish request after a failed publish" }),
);

interface CaptureDecisionOptions extends DecisionOptions {
  readonly decidedAt: number;
}

const captureDecision = Effect.fn("apps.publishRequests.captureDecision")(
  function* ({ request, consent, decision, decidedAt }: CaptureDecisionOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics.sessionFromAuth(consent.current).capture("app_publish_decided", {
      app_id: request.app.id,
      request_id: request.id,
      version_id: request.version.id,
      decision,
      decided_by_requester: request.requestedByMemberId === consent.current.member.id,
      wait_ms: Math.max(0, decidedAt - request.createdAt.getTime()),
      $insert_id: `app-publish-decided-${request.id}`,
    });
  },
  logAndIgnoreFailure({ label: "Could not capture the publish decision" }),
);

export const approveAppPublishRequest = Effect.fn("apps.publishRequests.approve")(function* ({
  requestId,
  config = {},
}: typeof ApproveAppPublishRequestPayload.Type) {
  const db = yield* PrismaService;

  const { consent, request } = yield* requireDecider(requestId);
  const manifest = yield* decodeStoredManifest(request.version.manifest);
  const install = yield* liveWorkspaceInstall(request);
  const merged = yield* mergeStoredInstallConfig({
    installId: Option.map(install, ({ id }) => id),
    schema: manifest.installConfig,
    config,
  });

  yield* checkRequestedRelease({ request, manifest });

  const decidedAt = yield* claimDecision({ request, consent, decision: "approved" });
  const approver = { memberId: consent.current.member.id, userId: consent.current.user.id };
  const reopen = (cause: Cause.Cause<unknown>) =>
    Effect.logError("Publishing a requested app version failed", { requestId, cause }).pipe(
      Effect.zipRight(releaseClaim(request)),
    );
  const published = yield* publishRequestedVersion({ request, manifest, approver }).pipe(
    Effect.tapErrorCause(reopen),
    Effect.mapError(() => new AppPublishFailedError({ requestId })),
  );

  yield* installForWorkspace({ request, consent, config: merged }).pipe(
    Effect.tapErrorCause(reopen),
    Effect.catchTag("DbError", () => Effect.fail(new AppPublishFailedError({ requestId }))),
  );

  yield* db.appPublishRequest
    .update({ where: { id: requestId }, data: { publishedVersionId: published.id } })
    .pipe(Effect.mapError(dbFailure("Failed to record the published version")));
  yield* clearRequestNotifications(requestId);
  yield* settleRequestActivity({ requestId, deciderId: consent.current.member.id });
  yield* captureDecision({ request, consent, decision: "approved", decidedAt });

  return yield* publishRequestView(yield* loadPublishRequest({ requestId, consent }), consent);
});

export const declineAppPublishRequest = Effect.fn("apps.publishRequests.decline")(function* (
  requestId: string,
) {
  const { consent, request } = yield* requireDecider(requestId);
  const decidedAt = yield* claimDecision({ request, consent, decision: "declined" });

  yield* clearRequestNotifications(requestId);
  yield* settleRequestActivity({ requestId, deciderId: consent.current.member.id });
  yield* captureDecision({ request, consent, decision: "declined", decidedAt });

  return yield* publishRequestView(yield* loadPublishRequest({ requestId, consent }), consent);
});
