import { Schema } from "effect";
import { AppInstallKindSchema } from "./schemas";

export const AppInstallLinkInvalidReason = Schema.Literal(
  "unknown-client",
  "redirect-uri-mismatch",
  "unsupported-challenge-method",
  "invalid-challenge",
);

export class AppInstallLinkInvalidError extends Schema.TaggedError<AppInstallLinkInvalidError>()(
  "AppInstallLinkInvalidError",
  { reason: AppInstallLinkInvalidReason },
) {}

export const AppNotInstallableReason = Schema.Literal(
  "private",
  "unpublished",
  "suspended",
  "dev-unavailable",
  "link-only",
);

export class AppNotInstallableError extends Schema.TaggedError<AppNotInstallableError>()(
  "AppNotInstallableError",
  { appId: Schema.String, reason: AppNotInstallableReason },
) {}

export class AppInstallNotPermittedError extends Schema.TaggedError<AppInstallNotPermittedError>()(
  "AppInstallNotPermittedError",
  { kind: AppInstallKindSchema },
) {}

export class AppInstallNotFoundError extends Schema.TaggedError<AppInstallNotFoundError>()(
  "AppInstallNotFoundError",
  { installId: Schema.String },
) {}

export class AppReconsentNotRequiredError extends Schema.TaggedError<AppReconsentNotRequiredError>()(
  "AppReconsentNotRequiredError",
  { installId: Schema.String },
) {}

export const AppInstallConfigIssueSchema = Schema.Struct({
  key: Schema.String,
  problem: Schema.Literal("missing", "type", "unknown", "too-large"),
});

export class AppInstallConfigInvalidError extends Schema.TaggedError<AppInstallConfigInvalidError>()(
  "AppInstallConfigInvalidError",
  { issues: Schema.Array(AppInstallConfigIssueSchema) },
) {}

export class AppInstallVersionUnavailableError extends Schema.TaggedError<AppInstallVersionUnavailableError>()(
  "AppInstallVersionUnavailableError",
  { versionId: Schema.String },
) {}
