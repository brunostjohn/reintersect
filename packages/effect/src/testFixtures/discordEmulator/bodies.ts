import type { DiscordEmulatorReply } from "#testFixtures/discordEmulator/types";
import { Either, Schema } from "effect";
import { count, list, nullable, text } from "#services/discord/fields";
import { invalidFormBody } from "#testFixtures/discordEmulator/replies";

const AllowedMentionsBody = Schema.Struct({
  parse: list(Schema.String),
  users: list(Schema.String),
  roles: list(Schema.String),
});

const MessageReferenceBody = Schema.Struct({
  messageId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("message_id")),
});

const messageFields = {
  content: text,
  embeds: list(Schema.Unknown),
  components: list(Schema.Unknown),
  allowedMentions: nullable(AllowedMentionsBody).pipe(Schema.fromKey("allowed_mentions")),
  flags: count,
};

export const MessageBody = Schema.Struct({
  ...messageFields,
  messageReference: nullable(MessageReferenceBody).pipe(Schema.fromKey("message_reference")),
});

const messageEditFields = {
  flags: nullable(Schema.Number),
  content: nullable(Schema.String),
  embeds: nullable(Schema.Array(Schema.Unknown)),
  components: nullable(Schema.Array(Schema.Unknown)),
  allowedMentions: nullable(AllowedMentionsBody).pipe(Schema.fromKey("allowed_mentions")),
};

const AttachmentEditBody = Schema.Struct({
  id: Schema.Union(Schema.String, Schema.Number),
  filename: Schema.optional(Schema.String),
});

export const MessageEditBody = Schema.Struct(messageEditFields);

export const WebhookMessageEditBody = Schema.Struct({
  ...messageEditFields,
  attachments: Schema.optionalWith(Schema.Array(AttachmentEditBody), { as: "Option" }),
});

export const WebhookExecuteBody = Schema.Struct({
  ...messageFields,
  username: nullable(Schema.String),
  avatarUrl: nullable(Schema.String).pipe(Schema.fromKey("avatar_url")),
  threadName: nullable(Schema.String).pipe(Schema.fromKey("thread_name")),
  appliedTags: list(Schema.String).pipe(Schema.fromKey("applied_tags")),
});

export const WebhookCreateBody = Schema.Struct({ name: text });

export const ThreadFromMessageBody = Schema.Struct({
  name: text,
  autoArchiveMinutes: nullable(Schema.Number).pipe(Schema.fromKey("auto_archive_duration")),
});

export const ForumPostBody = Schema.Struct({
  name: text,
  message: Schema.Struct(messageFields),
  appliedTags: list(Schema.String).pipe(Schema.fromKey("applied_tags")),
  autoArchiveMinutes: nullable(Schema.Number).pipe(Schema.fromKey("auto_archive_duration")),
});

export const ThreadPatchBody = Schema.Struct({
  name: nullable(Schema.String),
  archived: nullable(Schema.Boolean),
  locked: nullable(Schema.Boolean),
  appliedTags: nullable(Schema.Array(Schema.String)).pipe(Schema.fromKey("applied_tags")),
});

export const CommandsBody = Schema.Array(
  Schema.Struct({ name: Schema.String }, { key: Schema.String, value: Schema.Unknown }),
);

export const TokenExchangeBody = Schema.Struct({
  grantType: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("grant_type")),
  code: Schema.String,
  redirectUri: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("redirect_uri")),
});

export const TokenRevokeBody = Schema.Struct({ token: Schema.String });

export const decodeBody = <A, I>(
  schema: Schema.Schema<A, I>,
  body: unknown,
): Either.Either<A, DiscordEmulatorReply> =>
  Either.mapLeft(Schema.decodeUnknownEither(schema)(body ?? {}), ({ message }) =>
    invalidFormBody("body", message),
  );
