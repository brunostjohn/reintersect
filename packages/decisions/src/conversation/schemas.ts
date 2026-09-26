import {
  CUSTOM_EMOJI_CAPTION_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_CHARSET,
  CUSTOM_EMOJI_NAME_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_MIN_LENGTH,
} from "@reintersect/effect/schema/customEmoji";
import { Schema } from "effect";
import { ConversationTextSchema, IdentifierSchema } from "#shared/schemaPrimitives";
import { TimestampSchema } from "#shared/timestamp";

export const DecisionMemberKindSchema = Schema.Literal("person", "app");

export const DecisionMemberSchema = Schema.Struct({
  memberId: IdentifierSchema,
  displayName: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  firstName: Schema.optional(Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200))),
  kind: Schema.optional(DecisionMemberKindSchema),
});

export const DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH = 500;
export const DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH = 200;
export const DECISION_OBJECT_REFERENCE_EMOJI_MAX_LENGTH = 100;
export const DECISION_OBJECT_REFERENCE_DESCRIPTION_MAX_LENGTH = 1000;
export const DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH = 2000;

const DecisionObjectReferenceFields = {
  referenceId: IdentifierSchema,
  label: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH),
  ),
  emoji: Schema.NullOr(
    Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_EMOJI_MAX_LENGTH)),
  ),
};

export const DecisionObjectReferenceSchema = Schema.Union(
  Schema.Struct({
    ...DecisionObjectReferenceFields,
    kind: Schema.Literal("circle"),
    contextLabel: Schema.Literal(null),
    description: Schema.NullOr(
      Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_DESCRIPTION_MAX_LENGTH)),
    ),
  }),
  Schema.Struct({
    ...DecisionObjectReferenceFields,
    kind: Schema.Literal("post"),
    contextLabel: Schema.NullOr(
      Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH)),
    ),
    context: Schema.NullOr(
      Schema.Union(
        Schema.Struct({
          type: Schema.Literal("decision"),
          title: Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_LABEL_MAX_LENGTH)),
          summary: Schema.String.pipe(
            Schema.maxLength(DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH),
          ),
        }),
        Schema.Struct({
          type: Schema.Literal("post_summary"),
          summary: Schema.String.pipe(
            Schema.maxLength(DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH),
          ),
        }),
      ),
    ),
  }),
);

export const DecisionContentSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: ConversationTextSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("personMention"),
    memberId: IdentifierSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("reference"),
    kind: Schema.Literal("circle", "post"),
    referenceId: IdentifierSchema,
  }),
);

export const DECISION_REACTION_MAX_EMOJI = 8;
export const DECISION_REACTION_MAX_MEMBERS = 12;

export const DecisionReactionSchema = Schema.Struct({
  emoji: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(100)),
  count: Schema.Int.pipe(Schema.greaterThanOrEqualTo(1)),
  memberIds: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(DECISION_REACTION_MAX_MEMBERS)),
});

export const DecisionMessageSchema = Schema.Struct({
  messageId: IdentifierSchema,
  kind: Schema.Literal("post", "reply", "resolution_note"),
  authorMemberId: IdentifierSchema,
  parentMessageId: Schema.NullOr(IdentifierSchema),
  createdAt: TimestampSchema,
  content: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
  reactions: Schema.optional(
    Schema.Array(DecisionReactionSchema).pipe(Schema.maxItems(DECISION_REACTION_MAX_EMOJI)),
  ),
});

export const DecisionCustomEmojiSchema = Schema.Struct({
  name: Schema.String.pipe(
    Schema.pattern(
      new RegExp(
        `^:[${CUSTOM_EMOJI_NAME_CHARSET}]{${CUSTOM_EMOJI_NAME_MIN_LENGTH},${CUSTOM_EMOJI_NAME_MAX_LENGTH}}:$`,
      ),
    ),
  ),
  meaning: Schema.NullOr(Schema.String.pipe(Schema.maxLength(CUSTOM_EMOJI_CAPTION_MAX_LENGTH))),
  removed: Schema.Boolean,
});

export const DecisionResolutionContextSchema = Schema.Struct({
  resolverMemberId: IdentifierSchema,
  mode: Schema.Literal("resolve", "reply_and_resolve"),
  note: Schema.optional(Schema.Never),
});

const DecisionConversationFieldsSchema = Schema.Struct({
  schemaVersion: Schema.Literal("1"),
  conversationId: IdentifierSchema,
  referenceTime: TimestampSchema,
  timezone: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(100)),
  anchorMessageId: Schema.NullOr(IdentifierSchema),
  resolution: Schema.optional(DecisionResolutionContextSchema),
  title: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
  members: Schema.Array(DecisionMemberSchema).pipe(Schema.minItems(1)),
  references: Schema.optional(Schema.Array(DecisionObjectReferenceSchema)),
  messages: Schema.Array(DecisionMessageSchema).pipe(Schema.minItems(1)),
  customEmoji: Schema.optional(Schema.Array(DecisionCustomEmojiSchema)),
});

export const DecisionConversationSchema = DecisionConversationFieldsSchema.pipe(
  Schema.annotations({ identifier: "DecisionConversation" }),
);

export type DecisionMemberKind = typeof DecisionMemberKindSchema.Type;
export type DecisionMember = typeof DecisionMemberSchema.Type;
export type DecisionObjectReference = typeof DecisionObjectReferenceSchema.Type;
export type DecisionContentSegment = typeof DecisionContentSegmentSchema.Type;
export type DecisionReaction = typeof DecisionReactionSchema.Type;
export type DecisionMessage = typeof DecisionMessageSchema.Type;
export type DecisionCustomEmoji = typeof DecisionCustomEmojiSchema.Type;
export type DecisionConversation = typeof DecisionConversationSchema.Type;
export type DecisionConversationFields = typeof DecisionConversationFieldsSchema.Type;
