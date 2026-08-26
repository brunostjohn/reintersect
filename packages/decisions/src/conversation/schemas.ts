import { Schema } from "effect";
import {
  ConversationTextSchema,
  IdentifierSchema,
  invariantFilter,
} from "#shared/schemaPrimitives";
import { TimestampSchema } from "#shared/timestamp";
import { conversationInvariants } from "./invariants";

export const DecisionMemberSchema = Schema.Struct({
  memberId: IdentifierSchema,
  displayName: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  firstName: Schema.optional(Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200))),
});

export const DecisionContentSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: ConversationTextSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("personMention"),
    memberId: IdentifierSchema,
  }),
);

export const DecisionMessageSchema = Schema.Struct({
  messageId: IdentifierSchema,
  kind: Schema.Literal("post", "reply"),
  authorMemberId: IdentifierSchema,
  parentMessageId: Schema.NullOr(IdentifierSchema),
  createdAt: TimestampSchema,
  content: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
});

export const DecisionResolutionContextSchema = Schema.Struct({
  resolverMemberId: Schema.NullOr(IdentifierSchema),
  mode: Schema.Literal("resolve", "reply_and_resolve"),
  note: Schema.optional(
    Schema.Struct({
      id: IdentifierSchema,
      content: Schema.Array(DecisionContentSegmentSchema).pipe(Schema.minItems(1)),
    }),
  ),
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
  messages: Schema.Array(DecisionMessageSchema).pipe(Schema.minItems(1)),
});

export const DecisionConversationSchema = DecisionConversationFieldsSchema.pipe(
  Schema.filter(invariantFilter(conversationInvariants)),
);

export type DecisionMember = typeof DecisionMemberSchema.Type;
export type DecisionContentSegment = typeof DecisionContentSegmentSchema.Type;
export type DecisionMessage = typeof DecisionMessageSchema.Type;
export type DecisionConversation = typeof DecisionConversationSchema.Type;
export type DecisionConversationFields = typeof DecisionConversationFieldsSchema.Type;
