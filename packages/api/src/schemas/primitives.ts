import { Schema } from "effect";
import {
  ReintersectCodeBlockLanguages,
  ReintersectEmojiNames,
  ReintersectMimeTypes,
} from "#documentValues.generated";

export type {
  ReintersectCodeBlockLanguage,
  ReintersectEmojiName,
  ReintersectMimeType,
} from "#documentValues.generated";
export {
  ReintersectCodeBlockLanguages,
  ReintersectEmojiNames,
  ReintersectMimeTypes,
} from "#documentValues.generated";

export const ReintersectApiStrictParseOptions = {
  errors: "all",
  onExcessProperty: "error",
} as const;

const identifier = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

/** Schema for a Reintersect user ID. */
export const ReintersectUserIdSchema = identifier;
/** Schema for a workspace member ID. */
export const ReintersectMemberIdSchema = identifier;
/** Schema for a workspace ID. */
export const ReintersectWorkspaceIdSchema = identifier;
/** Schema for a circle ID. */
export const ReintersectCircleIdSchema = identifier;
/** Schema for a conversation ID. */
export const ReintersectConversationIdSchema = identifier;
/** Schema for a reply ID. */
export const ReintersectReplyIdSchema = identifier;
/** Schema for a file ID. */
export const ReintersectFileIdSchema = identifier;
/** Schema for an app stream ID. */
export const ReintersectAppStreamIdSchema = identifier;
export const ReintersectApiKeyIdSchema = identifier;
/** Schema for the database-ID cursor returned by a list operation. */
export const ReintersectCursorSchema = identifier;

/** Schema for an exact, case-sensitive circle slug. */
export const ReintersectCircleSlugSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(128),
  Schema.pattern(/^[a-zA-Z0-9_-]+$/),
);

/** Schema for the access level attached to an API key. */
export const ReintersectApiAccessSchema = Schema.Literal("read", "readWrite");
export const ReintersectMentionTypeSchema = Schema.Literal("person", "circle", "conversation");
export const ReintersectCodeBlockLanguageSchema = Schema.Literal(...ReintersectCodeBlockLanguages);
export const ReintersectEmojiNameSchema = Schema.Literal(...ReintersectEmojiNames);
export const ReintersectMimeTypeSchema = Schema.Literal(...ReintersectMimeTypes);
/** Wire schema that decodes an ISO timestamp to a JavaScript `Date`. */
export const ReintersectDateSchema = Schema.DateFromString;
/** Schema for an HTTP or HTTPS URL. */
export const ReintersectHttpUrlSchema = Schema.String.pipe(Schema.pattern(/^https?:\/\/[^\s]+$/i));
export const ReintersectNonBlankStringSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.filter((value) => value.trim().length > 0, {
    message: () => "Expected a non-blank string",
  }),
);
/** Schema for a non-blank circle description. */
export const ReintersectCircleDescriptionSchema = ReintersectNonBlankStringSchema.pipe(
  Schema.maxLength(500),
);
export const ReintersectNonNegativeIntegerSchema = Schema.Number.pipe(
  Schema.int(),
  Schema.nonNegative(),
);
