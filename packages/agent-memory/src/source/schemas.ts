import {
  CUSTOM_EMOJI_CAPTION_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_CHARSET,
  CUSTOM_EMOJI_NAME_MAX_LENGTH,
  CUSTOM_EMOJI_NAME_MIN_LENGTH,
} from "@reintersect/effect/schema/customEmoji";
import { Schema } from "effect";
import {
  MemoryDateSchema,
  MemoryEvidenceTargetSchema,
  MemoryHandleSchema,
  MemoryIdentifierSchema,
  MemoryMessageRoleSchema,
  MemoryRepositoryOriginSchema,
  MemorySourceKindLiteral,
  MemoryTimestampSchema,
} from "#extraction/literalSchemas";
import { MemoryKindSchema } from "#schema/kind";
import { MemoryStatusSchema } from "#schema/memory";

const ProfileSchema = Schema.NullOr(Schema.String);
const DisplayNameSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(200));
const MessageTextSchema = Schema.String;

export const MemoryScopeHandleSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("member"), memberHandle: MemoryHandleSchema }),
  Schema.Struct({ kind: Schema.Literal("circle"), circleHandle: MemoryHandleSchema }),
  Schema.Struct({ kind: Schema.Literal("repository"), repositoryHandle: MemoryHandleSchema }),
  Schema.Struct({ kind: Schema.Literal("workspace") }),
);

export const MemorySourceModeSchema = Schema.Struct({
  personalExtraction: Schema.Boolean,
  sourceKind: MemorySourceKindLiteral,
  privateSource: Schema.optional(Schema.Boolean),
});

export const MemoryCustomEmojiSourceSchema = Schema.Struct({
  name: Schema.String.pipe(
    Schema.pattern(
      new RegExp(
        `^:[${CUSTOM_EMOJI_NAME_CHARSET}]{${CUSTOM_EMOJI_NAME_MIN_LENGTH},${CUSTOM_EMOJI_NAME_MAX_LENGTH}}:$`,
      ),
    ),
  ),
  meaning: Schema.NullOr(Schema.String.pipe(Schema.maxLength(CUSTOM_EMOJI_CAPTION_MAX_LENGTH))),
});

export const MemoryWorkspaceSourceSchema = Schema.Struct({
  name: DisplayNameSchema,
  profile: ProfileSchema,
  customEmoji: Schema.optional(Schema.Array(MemoryCustomEmojiSourceSchema)),
});

export const MemoryPersonSourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  name: DisplayNameSchema,
  isOwner: Schema.Boolean,
  external: Schema.optional(Schema.Boolean),
  personId: Schema.optional(MemoryIdentifierSchema),
});

export const MemoryPersonProfileSourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  profile: Schema.String,
});

export const MemoryMemberDirectorySourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  name: DisplayNameSchema,
});

export const MemoryCircleBookmarkSourceSchema = Schema.Struct({
  name: Schema.String.pipe(Schema.maxLength(120)),
  href: Schema.String.pipe(Schema.maxLength(2048)),
  folder: Schema.NullOr(Schema.String.pipe(Schema.maxLength(120))),
});

export const MemoryCircleSourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  name: DisplayNameSchema,
  isPrimary: Schema.Boolean,
  profile: ProfileSchema,
  bookmarks: Schema.optional(Schema.Array(MemoryCircleBookmarkSourceSchema)),
});

export const MemoryRepositorySourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  label: DisplayNameSchema,
  defaultBranch: Schema.NullOr(Schema.String),
  origin: MemoryRepositoryOriginSchema,
  profile: ProfileSchema,
});

export const MemoryExistingMemorySourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  text: Schema.String,
  kind: MemoryKindSchema,
  scope: MemoryScopeHandleSchema,
  status: MemoryStatusSchema,
  recordedOn: MemoryTimestampSchema,
});

export const MemoryPriorMessageSourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  from: Schema.NullOr(MemoryHandleSchema),
  role: MemoryMessageRoleSchema,
  observedOn: MemoryTimestampSchema,
  text: MessageTextSchema,
});

export const MemoryReactionSourceSchema = Schema.Struct({
  emoji: Schema.String,
  count: Schema.Int.pipe(Schema.greaterThanOrEqualTo(1)),
  by: Schema.Array(MemoryHandleSchema),
});

export const MemoryNewMessageSourceSchema = Schema.Struct({
  handle: MemoryHandleSchema,
  from: Schema.NullOr(MemoryHandleSchema),
  role: MemoryMessageRoleSchema,
  observedOn: MemoryTimestampSchema,
  context: Schema.Boolean,
  evidenceFor: Schema.NullOr(MemoryEvidenceTargetSchema),
  repositoryHandle: Schema.NullOr(MemoryHandleSchema),
  text: MessageTextSchema,
  servingRequestOf: Schema.NullOr(MemoryHandleSchema),
  reactions: Schema.optional(Schema.Array(MemoryReactionSourceSchema)),
});

export const MemoryMemberIdentitySchema = Schema.Struct({
  handle: MemoryHandleSchema,
  memberId: MemoryIdentifierSchema,
});

export const MemoryCircleIdentitySchema = Schema.Struct({
  handle: MemoryHandleSchema,
  teamId: MemoryIdentifierSchema,
});

export const MemoryRepositoryIdentitySchema = Schema.Struct({
  handle: MemoryHandleSchema,
  repositoryId: MemoryIdentifierSchema,
});

export const MemoryMemoryIdentitySchema = Schema.Struct({
  handle: MemoryHandleSchema,
  memoryId: MemoryIdentifierSchema,
});

const messageIdentityFields = {
  handle: MemoryHandleSchema,
  authorMemberId: Schema.NullOr(MemoryIdentifierSchema),
};

export const MemoryLinkedRecordIdentitySchema = Schema.Struct({
  externalRef: Schema.String,
  externalUrl: Schema.String,
  connectorResourceId: Schema.NullOr(MemoryIdentifierSchema),
  text: Schema.String,
});

const linkedRecordsField = {
  linkedRecords: Schema.optional(Schema.Array(MemoryLinkedRecordIdentitySchema)),
};

export const MemoryMessageIdentitySchema = Schema.Union(
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("agentConversation"),
    conversationId: MemoryIdentifierSchema,
    messageId: Schema.NullOr(MemoryIdentifierSchema),
    eventId: Schema.NullOr(MemoryIdentifierSchema),
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("codingCommand"),
    conversationId: MemoryIdentifierSchema,
    codingCommandId: MemoryIdentifierSchema,
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("codingSession"),
    codingSessionId: MemoryIdentifierSchema,
    eventId: MemoryIdentifierSchema,
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("post"),
    postId: MemoryIdentifierSchema,
    ...linkedRecordsField,
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("reply"),
    postId: Schema.NullOr(MemoryIdentifierSchema),
    replyId: MemoryIdentifierSchema,
    ...linkedRecordsField,
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("call"),
    callId: MemoryIdentifierSchema,
    postId: MemoryIdentifierSchema,
    transcriptVersion: Schema.Int,
    segment: Schema.Struct({ id: MemoryIdentifierSchema, seq: Schema.Int, startMs: Schema.Int }),
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("connector"),
    externalRef: MemoryIdentifierSchema,
    eventId: MemoryIdentifierSchema,
    externalUrl: MemoryIdentifierSchema,
    connectorResourceId: Schema.optional(MemoryIdentifierSchema),
  }),
  Schema.Struct({
    ...messageIdentityFields,
    kind: Schema.Literal("directMessage"),
    memberChatMessageId: MemoryIdentifierSchema,
  }),
);

export const MemoryOutsidePersonIdentitySchema = Schema.Struct({
  name: DisplayNameSchema,
  personId: MemoryIdentifierSchema,
});

export const MemoryExtractionIdentitiesSchema = Schema.Struct({
  organizationId: MemoryIdentifierSchema,
  members: Schema.Array(MemoryMemberIdentitySchema),
  outsidePersons: Schema.optional(Schema.Array(MemoryOutsidePersonIdentitySchema)),
  circleIds: Schema.Array(MemoryCircleIdentitySchema),
  repositoryIds: Schema.Array(MemoryRepositoryIdentitySchema),
  memoryIds: Schema.Array(MemoryMemoryIdentitySchema),
  messageIds: Schema.Array(MemoryMessageIdentitySchema),
});

export const MemoryExtractionSourceSchema = Schema.Struct({
  mode: MemorySourceModeSchema,
  currentDate: MemoryDateSchema,
  workspace: MemoryWorkspaceSourceSchema,
  people: Schema.Array(MemoryPersonSourceSchema),
  peopleProfiles: Schema.Array(MemoryPersonProfileSourceSchema),
  members: Schema.Array(MemoryMemberDirectorySourceSchema),
  circles: Schema.Array(MemoryCircleSourceSchema),
  repositories: Schema.Array(MemoryRepositorySourceSchema),
  existingMemories: Schema.Array(MemoryExistingMemorySourceSchema),
  priorMessages: Schema.Array(MemoryPriorMessageSourceSchema),
  newMessages: Schema.Array(MemoryNewMessageSourceSchema),
  identities: MemoryExtractionIdentitiesSchema,
}).annotations({ identifier: "MemoryExtractionSource" });
