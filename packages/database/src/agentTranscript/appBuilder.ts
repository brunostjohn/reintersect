import { Schema } from "effect";
import { AppSourceRepository } from "#agentTranscript/hostedRepositories";

const AppAccessChange = Schema.Literal(
  "scopes",
  "egress_hosts",
  "domains",
  "events",
  "mcp",
  "actions",
  "message_actions",
);

export type AppAccessChange = typeof AppAccessChange.Type;

const ShowAppPreviewFailureReason = Schema.Literal("not-found", "not-preview");

export type ShowAppPreviewFailureReason = typeof ShowAppPreviewFailureReason.Type;

export const ShowAppPreviewOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("ready"),
    appId: Schema.String,
    appName: Schema.String,
    versionId: Schema.String,
    versionNumber: Schema.Int,
    playgroundUrl: Schema.String,
    environmentUrl: Schema.String,
    sourceRepository: Schema.optional(Schema.NullOr(AppSourceRepository)),
  }),
  Schema.Struct({ status: Schema.Literal("failed"), reason: ShowAppPreviewFailureReason }),
);

export type ShowAppPreviewOutput = typeof ShowAppPreviewOutput.Type;

const ProposeAppPublishFailureReason = Schema.Literal(
  "not-found",
  "not-preview",
  "no-bundle",
  "already-published",
);

export type ProposeAppPublishFailureReason = typeof ProposeAppPublishFailureReason.Type;

export const ProposeAppPublishOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("proposed"),
    requestId: Schema.String,
    appId: Schema.String,
    appName: Schema.String,
    versionId: Schema.String,
    versionNumber: Schema.Int,
    reviewUrl: Schema.String,
    reviewer: Schema.Literal("you", "admins"),
    firstPublish: Schema.Boolean,
    accessChanges: Schema.Array(AppAccessChange),
  }),
  Schema.Struct({ status: Schema.Literal("failed"), reason: ProposeAppPublishFailureReason }),
);

export type ProposeAppPublishOutput = typeof ProposeAppPublishOutput.Type;

const TryAppPreviewFailureReason = Schema.Literal(
  "not-found",
  "not-preview",
  "not-this-conversation",
  "not-installed",
  "unknown-command",
  "unknown-action",
  "invalid-input",
  "app-error",
  "timeout",
  "unreachable",
  "invalid-answer",
  "needs-approval",
);

export type TryAppPreviewFailureReason = typeof TryAppPreviewFailureReason.Type;

const TryAppPreviewRun = Schema.Struct({
  kind: Schema.Literal("command", "messageAction"),
  name: Schema.String,
});

export type TryAppPreviewRun = typeof TryAppPreviewRun.Type;

const TryAppPreviewFinding = Schema.Struct({ path: Schema.String, message: Schema.String });

export type TryAppPreviewFinding = typeof TryAppPreviewFinding.Type;

const TryAppPreviewBlock = Schema.Struct({
  blockId: Schema.String,
  appId: Schema.String,
  blockType: Schema.String,
  title: Schema.String,
  summary: Schema.String,
  text: Schema.String,
});

export type TryAppPreviewBlock = typeof TryAppPreviewBlock.Type;

const TryAppPreviewNotice = Schema.Struct({
  tone: Schema.Literal("neutral", "info", "success", "warning", "danger"),
  text: Schema.String,
});

export type TryAppPreviewNotice = typeof TryAppPreviewNotice.Type;

export const TryAppPreviewOutput = Schema.Union(
  Schema.Struct({
    status: Schema.Literal("answered", "streaming", "deferred"),
    appId: Schema.String,
    appName: Schema.String,
    versionId: Schema.String,
    versionNumber: Schema.Int,
    run: TryAppPreviewRun,
    visibility: Schema.Literal("public", "private"),
    text: Schema.String,
    notice: Schema.optional(TryAppPreviewNotice),
    block: Schema.optional(TryAppPreviewBlock),
    updates: Schema.Array(Schema.String),
    findings: Schema.Array(TryAppPreviewFinding),
    sourceRepository: Schema.optional(Schema.NullOr(AppSourceRepository)),
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    reason: TryAppPreviewFailureReason,
    run: Schema.optional(TryAppPreviewRun),
    message: Schema.optional(Schema.String),
    findings: Schema.Array(TryAppPreviewFinding),
  }),
);

export type TryAppPreviewOutput = typeof TryAppPreviewOutput.Type;
