import { Schema } from "effect";

export const SlackOperation = Schema.Literal(
  "clientCreate",
  "oauthAccess",
  "authRevoke",
  "teamInfo",
  "conversationsList",
  "conversationsMembers",
  "usersList",
  "emojiList",
  "bookmarksList",
  "pinsList",
  "chatPostMessage",
  "searchMessages",
  "fileDownload",
  "imageDownload",
  "connectAuthorize",
  "connectOauthAccess",
  "connectOpenIdUserInfo",
  "chatUpdate",
  "chatDelete",
  "conversationsJoin",
  "conversationsInfo",
  "conversationsHistory",
  "usersInfo",
  "usergroupsList",
  "pinsAdd",
  "pinsRemove",
  "reactionsAdd",
  "reactionsRemove",
  "reactionsGet",
  "filesInfo",
  "responseUrl",
);

export type SlackOperation = Schema.Schema.Type<typeof SlackOperation>;

export const SlackTokenInvalidCode = Schema.Literal(
  "invalid_auth",
  "token_revoked",
  "account_inactive",
  "not_authed",
  "token_expired",
);

export type SlackTokenInvalidCode = Schema.Schema.Type<typeof SlackTokenInvalidCode>;

export class SlackPlatformCause extends Schema.TaggedError<SlackPlatformCause>()(
  "SlackPlatformCause",
  { code: Schema.String },
) {}

export class SlackRequestCause extends Schema.TaggedError<SlackRequestCause>()(
  "SlackRequestCause",
  { message: Schema.String },
) {}

export class SlackHttpStatusCause extends Schema.TaggedError<SlackHttpStatusCause>()(
  "SlackHttpStatusCause",
  { status: Schema.Number },
) {}

export class SlackDecodeCause extends Schema.TaggedError<SlackDecodeCause>()("SlackDecodeCause", {
  message: Schema.String,
}) {}

export const SlackApiErrorCause = Schema.Union(
  SlackPlatformCause,
  SlackRequestCause,
  SlackHttpStatusCause,
  SlackDecodeCause,
);

export type SlackApiErrorCause = Schema.Schema.Type<typeof SlackApiErrorCause>;

export class SlackApiError extends Schema.TaggedError<SlackApiError>()("SlackApiError", {
  operation: SlackOperation,
  cause: SlackApiErrorCause,
}) {}

export class SlackRateLimitedError extends Schema.TaggedError<SlackRateLimitedError>()(
  "SlackRateLimitedError",
  { operation: SlackOperation, retryAfterMs: Schema.Number },
) {}

export class SlackTokenInvalidError extends Schema.TaggedError<SlackTokenInvalidError>()(
  "SlackTokenInvalidError",
  { operation: SlackOperation, code: SlackTokenInvalidCode },
) {}

export const SlackError = Schema.Union(
  SlackApiError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
);

export type SlackError = Schema.Schema.Type<typeof SlackError>;
