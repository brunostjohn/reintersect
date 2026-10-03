import type {
  SlackImportAnalyticsFailureReason,
  SlackImportAnalyticsStage,
} from "@reintersect/effect/services";
import type {
  SlackImportFailureCode,
  SlackImportStage,
  SlackImportSubject,
  SlackImportTrack,
  SlackImportTrackStatus,
} from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import {
  S3Error,
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, AnalyticsService } from "@reintersect/effect/services";
import {
  ExportDecodeError,
  ExportManifestMissingError,
  ZipEntryReadError,
  ZipEntryTooLargeError,
  ZipOpenError,
} from "@reintersect/slack-export";
import { Clock, Effect, Match, Option, Schema } from "effect";

export class SlackImportTokenMissingError extends Schema.TaggedError<SlackImportTokenMissingError>()(
  "SlackImportTokenMissingError",
  { importId: Schema.String },
) {}

const FAILURE_REASONS: Readonly<Record<SlackImportFailureCode, SlackImportAnalyticsFailureReason>> =
  {
    slackAccessDenied: "slack_access_denied",
    slackAuthRevoked: "slack_auth_revoked",
    slackScopeMissing: "slack_scope_missing",
    slackEnterpriseUnsupported: "slack_enterprise_unsupported",
    slackRateLimited: "slack_rate_limited",
    slackUnavailable: "slack_unavailable",
    exportInvalid: "export_invalid",
    exportWorkspaceMismatch: "export_workspace_mismatch",
    exportTooLarge: "export_too_large",
    storageUnavailable: "storage_unavailable",
    internal: "internal",
  };

const trackStatus = <A>(track: SlackImportTrack, value: A) =>
  Match.value(track).pipe(
    Match.when("snapshot", () => ({ snapshotStatus: value })),
    Match.when("proposal", () => ({ proposalStatus: value })),
    Match.when("circles", () => ({ circlesStatus: value })),
    Match.when("probe", () => ({ probeStatus: value })),
    Match.when("extras", () => ({ extrasStatus: value })),
    Match.when("messages", () => ({ messagesStatus: value })),
    Match.when("files", () => ({ filesStatus: value })),
    Match.exhaustive,
  );

export const loadActiveImport = Effect.fn("slackImport.loadActiveImport")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  const row = yield* db.slackImport.findUnique({ where: { id: importId } });

  return Option.fromNullable(row).pipe(Option.filter(({ status }) => status === "active"));
});

interface TransitionTrackOptions {
  readonly importId: string;
  readonly track: SlackImportTrack;
  readonly from: ReadonlyArray<SlackImportTrackStatus>;
  readonly to: SlackImportTrackStatus;
}

export const transitionTrack = Effect.fn("slackImport.transitionTrack")(function* ({
  importId,
  track,
  from,
  to,
}: TransitionTrackOptions) {
  const db = yield* PrismaService;

  const transitioned = yield* db.slackImport.updateMany({
    where: { id: importId, status: "active", ...trackStatus(track, { in: [...from] }) },
    data: trackStatus(track, to),
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.track": track,
    "slack_import.track_status": to,
    "slack_import.transitioned": transitioned.count > 0,
  });

  return transitioned.count > 0;
});

export const importAnalyticsSession = Effect.fn("slackImport.analyticsSession")(function* ({
  organizationId,
  createdByMemberId,
}: SlackImportSubject) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const member = yield* Option.match(Option.fromNullable(createdByMemberId), {
    onNone: () => Effect.succeed(null),
    onSome: (id) => db.member.findUnique({ where: { id }, select: { id: true, userId: true } }),
  });

  return Option.fromNullable(member).pipe(
    Option.map(({ id, userId }) =>
      analytics.forSubject({ memberId: id, orgId: organizationId, userId }),
    ),
  );
});

interface FailImportOptions {
  readonly importId: string;
  readonly stage: SlackImportStage;
  readonly code: SlackImportFailureCode;
  readonly track?: SlackImportTrack;
}

export const failImport = Effect.fn("slackImport.failImport")(function* ({
  importId,
  stage,
  code,
  track,
}: FailImportOptions) {
  const db = yield* PrismaService;

  const failed = yield* db.slackImport.updateMany({
    where: { id: importId, status: "active" },
    data: {
      status: "failed",
      failedStage: stage,
      failureCode: code,
      ...Option.match(Option.fromNullable(track), {
        onNone: () => ({}),
        onSome: (failedTrack) => trackStatus(failedTrack, "failed" as const),
      }),
    },
  });

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.failed_stage": stage,
    "slack_import.failure_code": code,
    "slack_import.failed": failed.count > 0,
  });

  if (failed.count === 0) return false;

  const row = yield* db.slackImport.findUniqueOrThrow({
    where: { id: importId },
    select: { id: true, organizationId: true, createdByMemberId: true },
  });
  const session = yield* importAnalyticsSession(row);
  const failedAt = yield* Clock.currentTimeMillis;

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_failed", {
        import_id: importId,
        stage: stage satisfies SlackImportAnalyticsStage,
        reason: FAILURE_REASONS[code],
        $insert_id: `slack-import-failed-${importId}-${stage}-${failedAt}`,
      }),
  });

  return true;
});

export const importToken = Effect.fn("slackImport.importToken")(function* (importId: string) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const secrets = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { tokenEnvelope: true },
  });
  const envelope = yield* Option.fromNullable(secrets?.tokenEnvelope).pipe(
    Option.match({
      onNone: () => Effect.fail(new SlackImportTokenMissingError({ importId })),
      onSome: Effect.succeed,
    }),
  );

  return yield* encryption.decryptSlackImportToken({ importId, envelope });
});

const slackApiFailureCode = ({ cause }: SlackApiError) =>
  Match.value(cause).pipe(
    Match.tag("SlackPlatformCause", ({ code }) =>
      Match.value(code).pipe(
        Match.when("missing_scope", (): SlackImportFailureCode => "slackScopeMissing"),
        Match.when("access_denied", (): SlackImportFailureCode => "slackAccessDenied"),
        Match.orElse((): SlackImportFailureCode => "slackUnavailable"),
      ),
    ),
    Match.tag("SlackDecodeCause", (): SlackImportFailureCode => "internal"),
    Match.orElse((): SlackImportFailureCode => "slackUnavailable"),
  );

export const failureCodeFor = (error: unknown) =>
  Match.value(error).pipe(
    Match.whenOr(
      Match.instanceOf(SlackTokenInvalidError),
      Match.instanceOf(SlackImportTokenMissingError),
      (): SlackImportFailureCode => "slackAuthRevoked",
    ),
    Match.when(
      Match.instanceOf(SlackRateLimitedError),
      (): SlackImportFailureCode => "slackRateLimited",
    ),
    Match.when(Match.instanceOf(SlackApiError), slackApiFailureCode),
    Match.when(Match.instanceOf(S3Error), (): SlackImportFailureCode => "storageUnavailable"),
    Match.when(
      Match.instanceOf(ZipEntryTooLargeError),
      (): SlackImportFailureCode => "exportTooLarge",
    ),
    Match.whenOr(
      Match.instanceOf(ZipOpenError),
      Match.instanceOf(ZipEntryReadError),
      Match.instanceOf(ExportDecodeError),
      Match.instanceOf(ExportManifestMissingError),
      (): SlackImportFailureCode => "exportInvalid",
    ),
    Match.orElse((): SlackImportFailureCode => "internal"),
  );
