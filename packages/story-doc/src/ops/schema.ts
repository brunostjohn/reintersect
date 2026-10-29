import { StoryBlockOwnerSchema, StoryGateSchema } from "@reintersect/effect/schema";
import { TextAnchorSchema } from "@reintersect/tiptap/isomorphic";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Schema } from "effect";

export const StoryBlockIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const StoryBlockHashSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

export const StoryStreamIdSchema = Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9_-]{1,64}$/));

export const PURGE_EVIDENCE_REF_KINDS = [
  "chatMessage",
  "dmMessage",
  "conversation",
  "agentChat",
  "agentMessage",
  "call",
  "decision",
  "codingSession",
] as const;

export const PurgeEvidenceRefSchema = Schema.Struct({
  kind: Schema.Literal(...PURGE_EVIDENCE_REF_KINDS),
  id: Schema.NonEmptyString,
});

export const StoryWriteOriginSchema = Schema.Struct({
  kind: Schema.Literal("agent", "purge"),
  writeId: Schema.NonEmptyString,
  passGate: Schema.NullOr(StoryGateSchema),
  revisionId: Schema.NullOr(Schema.String),
  steerId: Schema.NullOr(Schema.String),
  requestedByMemberId: Schema.NullOr(Schema.String),
});

export const BlockRefSchema = Schema.Union(
  Schema.Literal("start", "end"),
  Schema.Struct({ blockId: StoryBlockIdSchema }),
);

export const StoryInlinePositionSchema = Schema.Union(
  Schema.Literal("start", "end"),
  TextAnchorSchema,
);

export const StoryBlockSlotSchema = Schema.Struct({
  parentId: Schema.NullOr(StoryBlockIdSchema),
  afterId: Schema.NullOr(StoryBlockIdSchema),
});

export const StoryRevertChangeSchema = Schema.Union(
  Schema.TaggedStruct("removeBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
  }),
  Schema.TaggedStruct("restoreBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    before: StoryNodeJsonSchema,
    gate: Schema.NullOr(StoryGateSchema),
  }),
  Schema.TaggedStruct("reinsertBlock", {
    blockId: StoryBlockIdSchema,
    before: StoryNodeJsonSchema,
    slot: StoryBlockSlotSchema,
    gate: Schema.NullOr(StoryGateSchema),
  }),
  Schema.TaggedStruct("returnBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    slot: StoryBlockSlotSchema,
    gate: Schema.NullOr(StoryGateSchema),
  }),
  Schema.TaggedStruct("restoreTitle", {
    expectedHash: StoryBlockHashSchema,
    emoji: Schema.NullOr(Schema.String),
    title: Schema.String,
  }),
);

export const StoryPassageRangeSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  ...TextAnchorSchema.fields,
});

export const StoryInitRegionsSchema = Schema.Struct({
  now: Schema.Array(StoryNodeJsonSchema),
  history: Schema.Array(StoryNodeJsonSchema),
});

export const StoryAgentOpSchema = Schema.Union(
  Schema.TaggedStruct("insertBlocks", {
    after: BlockRefSchema,
    blocks: Schema.NonEmptyArray(StoryNodeJsonSchema),
    gate: Schema.NullOr(StoryGateSchema),
  }),
  Schema.TaggedStruct("replaceBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    block: StoryNodeJsonSchema,
  }),
  Schema.TaggedStruct("replaceSegments", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    segments: Schema.NonEmptyArray(Schema.Array(StoryNodeJsonSchema)),
  }),
  Schema.TaggedStruct("deleteBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
  }),
  Schema.TaggedStruct("moveBlock", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    after: BlockRefSchema,
  }),
  Schema.TaggedStruct("insertInline", {
    blockId: StoryBlockIdSchema,
    expectedHash: StoryBlockHashSchema,
    at: StoryInlinePositionSchema,
    content: Schema.NonEmptyArray(StoryNodeJsonSchema),
    gate: StoryGateSchema,
  }),
  Schema.TaggedStruct("setTitle", {
    emoji: Schema.NullOr(Schema.String),
    title: Schema.String,
    expectedHash: Schema.optionalWith(StoryBlockHashSchema, { exact: true }),
  }),
  Schema.TaggedStruct("streamText", {
    streamId: StoryStreamIdSchema,
    after: BlockRefSchema,
    seq: Schema.NonNegativeInt,
    text: Schema.String,
    done: Schema.Boolean,
  }),
  Schema.TaggedStruct("commitStream", {
    streamId: StoryStreamIdSchema,
    blocks: Schema.Array(StoryNodeJsonSchema),
  }),
  Schema.TaggedStruct("cancelStream", { streamId: StoryStreamIdSchema }),
  Schema.TaggedStruct("revertWrite", {
    writeId: Schema.NonEmptyString,
    changes: Schema.NonEmptyArray(StoryRevertChangeSchema),
  }),
  Schema.TaggedStruct("gateContent", {
    blockIds: Schema.Array(StoryBlockIdSchema),
    ranges: Schema.Array(StoryPassageRangeSchema),
    gate: StoryGateSchema,
  }),
  Schema.TaggedStruct("ungateContent", {
    blockIds: Schema.Array(StoryBlockIdSchema),
    ranges: Schema.Array(StoryPassageRangeSchema),
    gate: StoryGateSchema,
  }),
  Schema.TaggedStruct("absorbStory", {
    fromStoryId: Schema.NonEmptyString,
    gate: Schema.NullOr(StoryGateSchema),
  }),
  Schema.TaggedStruct("initStory", {
    emoji: Schema.NullOr(Schema.String),
    title: Schema.String,
    regions: StoryInitRegionsSchema,
  }),
  Schema.TaggedStruct("purgeEvidence", {
    refs: Schema.NonEmptyArray(PurgeEvidenceRefSchema),
    machineBlockIds: Schema.Array(StoryBlockIdSchema),
    deletableBlockIds: Schema.Array(StoryBlockIdSchema),
    withinBlockIds: Schema.optional(Schema.NonEmptyArray(StoryBlockIdSchema)),
  }),
);

export const StoryWriteRequestSchema = Schema.Struct({
  origin: StoryWriteOriginSchema,
  ops: Schema.NonEmptyArray(StoryAgentOpSchema),
  durability: Schema.Literal("applied", "persisted"),
});

export const StoryRejectReasonSchema = Schema.Literal(
  "blockNotFound",
  "blockChanged",
  "blockProtected",
  "invalidContent",
  "gateViolation",
  "streamClosed",
  "undoConflict",
  "notEmpty",
);

export const StoryOpResultSchema = Schema.Union(
  Schema.TaggedStruct("applied", {
    opIndex: Schema.NonNegativeInt,
    blockIds: Schema.Array(StoryBlockIdSchema),
    before: Schema.Array(StoryNodeJsonSchema),
    after: Schema.Array(StoryNodeJsonSchema),
    inverse: Schema.Array(StoryRevertChangeSchema),
  }),
  Schema.TaggedStruct("rejected", {
    opIndex: Schema.NonNegativeInt,
    reason: StoryRejectReasonSchema,
  }),
);

export const StoryWriteResultSchema = Schema.Struct({
  coreSeq: Schema.NonNegativeInt,
  results: Schema.Array(StoryOpResultSchema),
});

export const StoryReadRequestSchema = Schema.Struct({
  gates: Schema.NullOr(Schema.Array(StoryGateSchema)),
});

export const StoryBlockOriginSummarySchema = Schema.Struct({
  owner: StoryBlockOwnerSchema,
  humanAuthored: Schema.Boolean,
  lastHumanEditAt: Schema.NullOr(Schema.NonNegativeInt),
  lastAgentWriteId: Schema.NullOr(Schema.String),
});

export const StoryBlockRegionSchema = Schema.Literal("title", "now", "body", "live", "history");

export const StoryReadBlockSchema = Schema.Struct({
  blockId: StoryBlockIdSchema,
  hash: StoryBlockHashSchema,
  gate: Schema.NullOr(StoryGateSchema),
  origin: Schema.NullOr(StoryBlockOriginSummarySchema),
  region: StoryBlockRegionSchema,
});

export const StoryReadResultSchema = Schema.Struct({
  doc: StoryNodeJsonSchema,
  blocks: Schema.Array(StoryReadBlockSchema),
  coreSeq: Schema.NonNegativeInt,
});

export type PurgeEvidenceRef = typeof PurgeEvidenceRefSchema.Type;
export type PurgeEvidenceRefKind = PurgeEvidenceRef["kind"];
export type StoryWriteOrigin = typeof StoryWriteOriginSchema.Type;
export type BlockRef = typeof BlockRefSchema.Type;
export type StoryInlinePosition = typeof StoryInlinePositionSchema.Type;
export type StoryBlockSlot = typeof StoryBlockSlotSchema.Type;
export type StoryRevertChange = typeof StoryRevertChangeSchema.Type;
export type StoryPassageRange = typeof StoryPassageRangeSchema.Type;
export type StoryAgentOp = typeof StoryAgentOpSchema.Type;
export type StoryWriteRequest = typeof StoryWriteRequestSchema.Type;
export type StoryRejectReason = typeof StoryRejectReasonSchema.Type;
export type StoryOpResult = typeof StoryOpResultSchema.Type;
export type StoryWriteResult = typeof StoryWriteResultSchema.Type;
export type StoryReadRequest = typeof StoryReadRequestSchema.Type;
export type StoryBlockOriginSummary = typeof StoryBlockOriginSummarySchema.Type;
export type StoryBlockRegion = typeof StoryBlockRegionSchema.Type;
export type StoryReadBlock = typeof StoryReadBlockSchema.Type;
export type StoryReadResult = typeof StoryReadResultSchema.Type;
