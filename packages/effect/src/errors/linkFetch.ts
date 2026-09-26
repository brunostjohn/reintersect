import { Schema } from "effect";

export class LinkInvalidUrlError extends Schema.TaggedError<LinkInvalidUrlError>()(
  "LinkInvalidUrlError",
  {
    message: Schema.String,
  },
) {}

export class LinkBlockedError extends Schema.TaggedError<LinkBlockedError>()("LinkBlockedError", {
  host: Schema.String,
  message: Schema.String,
}) {}

export class LinkTimeoutError extends Schema.TaggedError<LinkTimeoutError>()("LinkTimeoutError", {
  host: Schema.String,
  message: Schema.String,
}) {}

export class LinkUnreachableError extends Schema.TaggedError<LinkUnreachableError>()(
  "LinkUnreachableError",
  {
    host: Schema.String,
    message: Schema.String,
  },
) {}

export class LinkUpstreamStatusError extends Schema.TaggedError<LinkUpstreamStatusError>()(
  "LinkUpstreamStatusError",
  {
    host: Schema.String,
    status: Schema.Number,
    message: Schema.String,
  },
) {}

export class LinkNotHtmlError extends Schema.TaggedError<LinkNotHtmlError>()("LinkNotHtmlError", {
  host: Schema.String,
  contentType: Schema.String,
  message: Schema.String,
}) {}

export class LinkTooLargeError extends Schema.TaggedError<LinkTooLargeError>()(
  "LinkTooLargeError",
  {
    host: Schema.String,
    limitBytes: Schema.Number,
    message: Schema.String,
  },
) {}

export const LinkFetchError = Schema.Union(
  LinkInvalidUrlError,
  LinkBlockedError,
  LinkTimeoutError,
  LinkUnreachableError,
  LinkUpstreamStatusError,
  LinkNotHtmlError,
  LinkTooLargeError,
);
export type LinkFetchError = Schema.Schema.Type<typeof LinkFetchError>;

export class LinkDnsError extends Schema.TaggedError<LinkDnsError>()("LinkDnsError", {
  host: Schema.String,
  message: Schema.String,
}) {}
