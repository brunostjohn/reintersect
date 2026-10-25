import {
  CUSTOM_EMOJI_CAPTION_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_CHARSET,
  CUSTOM_EMOJI_NAME_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_MIN_LENGTH,
} from "@reintersect/effect/schema/customEmoji";
import { ProvenanceCallMetadataSchema } from "@reintersect/tiptap/isomorphic";
import { Schema } from "effect";
import {
  ConversationTextSchema,
  IdentifierSchema,
  ReferenceIdentifierSchema,
} from "#shared/schemaPrimitives";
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
export const DECISION_MEMORY_CONTEXT_MAX_LENGTH = 1200;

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

export const DECISION_RESOURCE_PART_TEXT_MAX_LENGTH = 40_000;
export const DECISION_RESOURCE_PARTS_MAX = 250;

export const DecisionResourceProviderSchema = Schema.Literal("linear", "github", "granola", "web");

export const DecisionResourceObjectKindSchema = Schema.Literal(
  "issue",
  "pull_request",
  "project",
  "cycle",
  "repository",
  "file",
  "workflow",
  "run",
  "job",
  "note",
  "page",
);

export const DecisionResourcePartKindSchema = Schema.Literal(
  "body",
  "comment",
  "summary",
  "transcript",
);

export const DecisionResourceUnavailableReasonSchema = Schema.Literal(
  "gone",
  "disconnected",
  "provider_error",
  "unsupported",
  "empty",
  "budget",
  "pending",
);

export const DecisionResourcePartSchema = Schema.Struct({
  partId: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
  kind: DecisionResourcePartKindSchema,
  author: Schema.NullOr(
    Schema.String.pipe(
      Schema.nonEmptyString(),
      Schema.maxLength(DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH),
    ),
  ),
  bot: Schema.Boolean,
  url: Schema.NullOr(Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(4096))),
  text: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(DECISION_RESOURCE_PART_TEXT_MAX_LENGTH),
  ),
  truncated: Schema.Boolean,
  createdAt: Schema.NullOr(TimestampSchema),
});

export const DecisionResourceReferenceSchema = Schema.Struct({
  ...DecisionObjectReferenceFields,
  referenceId: ReferenceIdentifierSchema,
  kind: Schema.Literal("resource"),
  provider: DecisionResourceProviderSchema,
  identifier: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(4096)),
  url: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(4096)),
  contextLabel: Schema.NullOr(
    Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH)),
  ),
  objectKind: DecisionResourceObjectKindSchema,
  state: Schema.NullOr(
    Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_CONTEXT_LABEL_MAX_LENGTH)),
  ),
  linkedToPost: Schema.Boolean,
  parts: Schema.Array(DecisionResourcePartSchema).pipe(
    Schema.maxItems(DECISION_RESOURCE_PARTS_MAX),
  ),
  coverage: Schema.Literal("complete", "partial"),
  omittedKinds: Schema.Array(DecisionResourcePartKindSchema),
  capturedAt: TimestampSchema,
  unavailableReason: Schema.NullOr(DecisionResourceUnavailableReasonSchema),
});

export const DecisionCallResourcePartSchema = Schema.Struct({
  ...DecisionResourcePartSchema.fields,
  kind: Schema.Literal("transcript"),
  call: ProvenanceCallMetadataSchema,
  probable: Schema.optional(Schema.Boolean),
});

export const DecisionCallReferenceSchema = Schema.Struct({
  ...DecisionResourceReferenceSchema.fields,
  provider: Schema.Literal("reintersect"),
  objectKind: Schema.Literal("call"),
  callId: IdentifierSchema,
  transcriptVersion: Schema.Int.pipe(Schema.nonNegative()),
  startedAt: Schema.NullOr(TimestampSchema),
  endedAt: TimestampSchema,
  summaryContext: Schema.NullOr(
    Schema.String.pipe(Schema.maxLength(DECISION_OBJECT_REFERENCE_SUMMARY_MAX_LENGTH)),
  ),
  parts: Schema.Array(DecisionCallResourcePartSchema).pipe(
    Schema.maxItems(DECISION_RESOURCE_PARTS_MAX),
  ),
});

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
  DecisionResourceReferenceSchema,
  DecisionCallReferenceSchema,
);

export const DecisionObjectReferenceKindSchema = Schema.Literal("circle", "post", "resource");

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
    kind: DecisionObjectReferenceKindSchema,
    referenceId: ReferenceIdentifierSchema,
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
  attachmentContext: Schema.optional(Schema.String.pipe(Schema.maxLength(8192))),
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
  memberNameMatches: Schema.optional(
    Schema.Array(
      Schema.Struct({
        name: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200)),
        memberId: IdentifierSchema,
      }),
    ),
  ),
  ambiguousMemberNames: Schema.optional(
    Schema.Array(Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200))),
  ),
  references: Schema.optional(Schema.Array(DecisionObjectReferenceSchema)),
  messages: Schema.Array(DecisionMessageSchema).pipe(Schema.minItems(1)),
  memoryContext: Schema.optional(
    Schema.String.pipe(Schema.maxLength(DECISION_MEMORY_CONTEXT_MAX_LENGTH)),
  ),
  callsOmitted: Schema.optional(Schema.Boolean),
  customEmoji: Schema.optional(Schema.Array(DecisionCustomEmojiSchema)),
});

export const DecisionConversationSchema = DecisionConversationFieldsSchema.pipe(
  Schema.annotations({ identifier: "DecisionConversation" }),
);

export type DecisionMemberKind = typeof DecisionMemberKindSchema.Type;
export type DecisionMember = typeof DecisionMemberSchema.Type;
export type DecisionObjectReference = typeof DecisionObjectReferenceSchema.Type;
export type DecisionObjectReferenceKind = typeof DecisionObjectReferenceKindSchema.Type;
export type DecisionExternalResourceReference = typeof DecisionResourceReferenceSchema.Type;
export type DecisionCallReference = typeof DecisionCallReferenceSchema.Type;
export type DecisionCallResourcePart = typeof DecisionCallResourcePartSchema.Type;
export type DecisionResourceReference = DecisionExternalResourceReference | DecisionCallReference;
export type DecisionResourcePart =
  | typeof DecisionResourcePartSchema.Type
  | DecisionCallResourcePart;
export type DecisionResourcePartKind = typeof DecisionResourcePartKindSchema.Type;
export type DecisionResourceUnavailableReason = typeof DecisionResourceUnavailableReasonSchema.Type;
export type DecisionContentSegment = typeof DecisionContentSegmentSchema.Type;
export type DecisionReaction = typeof DecisionReactionSchema.Type;
export type DecisionMessage = typeof DecisionMessageSchema.Type;
export type DecisionCustomEmoji = typeof DecisionCustomEmojiSchema.Type;
export type DecisionConversation = typeof DecisionConversationSchema.Type;
export type DecisionConversationFields = typeof DecisionConversationFieldsSchema.Type;
