import { Schema } from "effect";

export class AppReferenceAppNotInstalledError extends Schema.TaggedError<AppReferenceAppNotInstalledError>()(
  "AppReferenceAppNotInstalledError",
  { appId: Schema.String },
) {}

export class AppReferenceKindNotSearchableError extends Schema.TaggedError<AppReferenceKindNotSearchableError>()(
  "AppReferenceKindNotSearchableError",
  { appId: Schema.String, kind: Schema.String },
) {}

export class AppReferenceSearchUnavailableError extends Schema.TaggedError<AppReferenceSearchUnavailableError>()(
  "AppReferenceSearchUnavailableError",
  { appId: Schema.String },
) {}
