import type {
  ChatImportAnalyticsFailureReason,
  ChatImportAnalyticsStage,
} from "@reintersect/effect/services";
import type {
  ChatImportFailureCode,
  ChatImportStage,
  ChatImportSubject,
  ChatImportTrack,
  ChatImportTrackStatus,
} from "#chatImport/types";
import {
  ZipEntryReadError,
  ZipEntryTooLargeError,
  ZipOpenError,
} from "@reintersect/chat-import/zip";
import { PrismaService } from "@reintersect/database";
import {
  S3Error,
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, AnalyticsService } from "@reintersect/effect/services";
import { ExportDecodeError, ExportManifestMissingError } from "@reintersect/slack-export";
import { Clock, Effect, Match, Option, Schema } from "effect";

export class ChatImportTokenMissingError extends Schema.TaggedError<ChatImportTokenMissingError>()(
  "ChatImportTokenMissingError",
  { importId: Schema.String },
) {}

const FAILURE_REASONS: Readonly<Record<ChatImportFailureCode, ChatImportAnalyticsFailureReason>> = {
  accessDenied: "access_denied",
  authRevoked: "auth_revoked",
  scopeMissing: "scope_missing",
  enterpriseUnsupported: "enterprise_unsupported",
  rateLimited: "rate_limited",
  providerUnavailable: "provider_unavailable",
  exportInvalid: "export_invalid",
  exportWorkspaceMismatch: "export_workspace_mismatch",
  exportTooLarge: "export_too_large",
  exportMarkdownRendered: "export_markdown_rendered",
  storageUnavailable: "storage_unavailable",
  missingPermissions: "missing_permissions",
  botRemoved: "bot_removed",
  internal: "internal",
};

const trackStatus = <A>(track: ChatImportTrack, value: A) =>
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

export const loadActiveImport = Effect.fn("chatImport.loadActiveImport")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  const row = yield* db.chatImport.findUnique({ where: { id: importId } });

  return Option.fromNullable(row).pipe(Option.filter(({ status }) => status === "active"));
});

interface TransitionTrackOptions {
  readonly importId: string;
  readonly track: ChatImportTrack;
  readonly from: ReadonlyArray<ChatImportTrackStatus>;
  readonly to: ChatImportTrackStatus;
}

export const transitionTrack = Effect.fn("chatImport.transitionTrack")(function* ({
  importId,
  track,
  from,
  to,
}: TransitionTrackOptions) {
  const db = yield* PrismaService;

  const transitioned = yield* db.chatImport.updateMany({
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

export const importAnalyticsSession = Effect.fn("chatImport.analyticsSession")(function* ({
  organizationId,
  createdByMemberId,
}: ChatImportSubject) {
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
  readonly stage: ChatImportStage;
  readonly code: ChatImportFailureCode;
  readonly track?: ChatImportTrack;
}

export const failImport = Effect.fn("chatImport.failImport")(function* ({
  importId,
  stage,
  code,
  track,
}: FailImportOptions) {
  const db = yield* PrismaService;

  const failed = yield* db.chatImport.updateMany({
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

  const row = yield* db.chatImport.findUniqueOrThrow({
    where: { id: importId },
    select: { id: true, organizationId: true, createdByMemberId: true, provider: true },
  });
  const session = yield* importAnalyticsSession(row);
  const failedAt = yield* Clock.currentTimeMillis;

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_failed", {
        import_id: importId,
        provider: row.provider,
        stage: stage satisfies ChatImportAnalyticsStage,
        reason: FAILURE_REASONS[code],
        $insert_id: `chat-import-failed-${importId}-${stage}-${failedAt}`,
      }),
  });

  return true;
});

export const importToken = Effect.fn("chatImport.importToken")(function* (importId: string) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const secrets = yield* db.chatImportPrivate.findUnique({
    where: { importId },
    select: { tokenEnvelope: true },
  });
  const envelope = yield* Option.fromNullable(secrets?.tokenEnvelope).pipe(
    Option.match({
      onNone: () => Effect.fail(new ChatImportTokenMissingError({ importId })),
      onSome: Effect.succeed,
    }),
  );

  return yield* encryption.decryptChatImportToken({ importId, envelope });
});

const slackApiFailureCode = ({ cause }: SlackApiError) =>
  Match.value(cause).pipe(
    Match.tag("SlackPlatformCause", ({ code }) =>
      Match.value(code).pipe(
        Match.when("missing_scope", (): ChatImportFailureCode => "scopeMissing"),
        Match.when("access_denied", (): ChatImportFailureCode => "accessDenied"),
        Match.orElse((): ChatImportFailureCode => "providerUnavailable"),
      ),
    ),
    Match.tag("SlackDecodeCause", (): ChatImportFailureCode => "internal"),
    Match.orElse((): ChatImportFailureCode => "providerUnavailable"),
  );

export const failureCodeFor = (error: unknown) =>
  Match.value(error).pipe(
    Match.whenOr(
      Match.instanceOf(SlackTokenInvalidError),
      Match.instanceOf(ChatImportTokenMissingError),
      (): ChatImportFailureCode => "authRevoked",
    ),
    Match.when(Match.instanceOf(SlackRateLimitedError), (): ChatImportFailureCode => "rateLimited"),
    Match.when(Match.instanceOf(SlackApiError), slackApiFailureCode),
    Match.when(Match.instanceOf(S3Error), (): ChatImportFailureCode => "storageUnavailable"),
    Match.when(
      Match.instanceOf(ZipEntryTooLargeError),
      (): ChatImportFailureCode => "exportTooLarge",
    ),
    Match.whenOr(
      Match.instanceOf(ZipOpenError),
      Match.instanceOf(ZipEntryReadError),
      Match.instanceOf(ExportDecodeError),
      Match.instanceOf(ExportManifestMissingError),
      (): ChatImportFailureCode => "exportInvalid",
    ),
    Match.orElse((): ChatImportFailureCode => "internal"),
  );
