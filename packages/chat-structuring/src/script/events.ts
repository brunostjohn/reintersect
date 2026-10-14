import { Schema } from "effect";
import {
  ChatAttachmentSchema,
  ReferenceKeySchema,
  ShortTextSchema,
  StatusPhaseSchema,
  TextSchema,
} from "#contract/index";
import { ConversationKeySchema, GoldSchema, OffsetMsSchema, ScriptIdSchema } from "./primitives.ts";

export const ScriptMessageSchema = Schema.Struct({
  kind: Schema.Literal("message"),
  id: ScriptIdSchema,
  atMs: OffsetMsSchema,
  circleId: ScriptIdSchema,
  authorId: ScriptIdSchema,
  text: TextSchema,
  replyToId: Schema.optionalWith(ScriptIdSchema, { exact: true }),
  threadRootId: Schema.optionalWith(ScriptIdSchema, { exact: true }),
  pane: Schema.Boolean,
  mentions: Schema.Array(ScriptIdSchema),
  references: Schema.Array(ReferenceKeySchema),
  attachments: Schema.Array(ChatAttachmentSchema),
  gold: GoldSchema,
  hard: Schema.Boolean,
  startsNewTopic: Schema.optionalWith(Schema.Boolean, { exact: true }),
});

export const ScriptReactionSchema = Schema.Struct({
  kind: Schema.Literal("reaction"),
  atMs: OffsetMsSchema,
  messageId: ScriptIdSchema,
  actorId: ScriptIdSchema,
  emoji: Schema.String.pipe(Schema.nonEmptyString()),
});

export const ScriptEditSchema = Schema.Struct({
  kind: Schema.Literal("edit"),
  atMs: OffsetMsSchema,
  messageId: ScriptIdSchema,
  text: TextSchema,
});

export const ScriptDeleteSchema = Schema.Struct({
  kind: Schema.Literal("delete"),
  atMs: OffsetMsSchema,
  messageId: ScriptIdSchema,
});

export const ScriptCorrectionActionSchema = Schema.Union(
  Schema.Struct({
    action: Schema.Literal("move"),
    messageId: ScriptIdSchema,
    to: ConversationKeySchema,
  }),
  Schema.Struct({ action: Schema.Literal("unfile"), messageId: ScriptIdSchema }),
  Schema.Struct({
    action: Schema.Literal("rename"),
    conversation: ConversationKeySchema,
    title: ShortTextSchema,
  }),
  Schema.Struct({
    action: Schema.Literal("status"),
    conversation: ConversationKeySchema,
    phase: StatusPhaseSchema,
    waitingOn: Schema.Array(ScriptIdSchema),
  }),
  Schema.Struct({
    action: Schema.Literal("merge"),
    conversation: ConversationKeySchema,
    into: ConversationKeySchema,
  }),
  Schema.Struct({
    action: Schema.Literal("split"),
    messageId: ScriptIdSchema,
    into: ConversationKeySchema,
  }),
  Schema.Struct({ action: Schema.Literal("confirmAgreed"), conversation: ConversationKeySchema }),
  Schema.Struct({ action: Schema.Literal("dismissAgreed"), conversation: ConversationKeySchema }),
);

export const ScriptCorrectionSchema = Schema.Struct({
  kind: Schema.Literal("correction"),
  atMs: OffsetMsSchema,
  actorId: ScriptIdSchema,
  correction: ScriptCorrectionActionSchema,
});

export const ScriptAgentRunSchema = Schema.Struct({
  kind: Schema.Literal("agentRun"),
  atMs: OffsetMsSchema,
  runId: ScriptIdSchema,
  conversation: ConversationKeySchema,
  state: Schema.Literal("started", "succeeded", "failed"),
  title: ShortTextSchema,
});

export const ScriptCallSchema = Schema.Struct({
  kind: Schema.Literal("call"),
  atMs: OffsetMsSchema,
  callId: ScriptIdSchema,
  circleId: ScriptIdSchema,
  state: Schema.Literal("started", "ended"),
  topics: Schema.Array(
    Schema.Struct({
      conversation: ConversationKeySchema,
      summary: ShortTextSchema,
      agreed: Schema.Boolean,
    }),
  ),
});

const resourceFields = {
  kind: Schema.Literal("resource"),
  atMs: OffsetMsSchema,
  conversation: ConversationKeySchema,
  reference: ReferenceKeySchema,
};

export const ScriptResourceSchema = Schema.Union(
  Schema.Struct({
    ...resourceFields,
    resource: Schema.Literal("pullRequest"),
    state: Schema.Literal("open", "merged", "closed"),
  }),
  Schema.Struct({
    ...resourceFields,
    resource: Schema.Literal("linear"),
    state: Schema.Literal("in_progress", "done", "canceled"),
  }),
);

export const ScriptDecisionSchema = Schema.Struct({
  kind: Schema.Literal("decision"),
  atMs: OffsetMsSchema,
  decisionId: ScriptIdSchema,
  conversation: ConversationKeySchema,
  title: ShortTextSchema,
});

export const ScriptEventSchema = Schema.Union(
  ScriptMessageSchema,
  ScriptReactionSchema,
  ScriptEditSchema,
  ScriptDeleteSchema,
  ScriptCorrectionSchema,
  ScriptAgentRunSchema,
  ScriptCallSchema,
  ScriptResourceSchema,
  ScriptDecisionSchema,
);

export type ScriptMessage = typeof ScriptMessageSchema.Type;
export type ScriptReaction = typeof ScriptReactionSchema.Type;
export type ScriptEdit = typeof ScriptEditSchema.Type;
export type ScriptDelete = typeof ScriptDeleteSchema.Type;
export type ScriptCorrectionAction = typeof ScriptCorrectionActionSchema.Type;
export type ScriptCorrection = typeof ScriptCorrectionSchema.Type;
export type ScriptAgentRun = typeof ScriptAgentRunSchema.Type;
export type ScriptCall = typeof ScriptCallSchema.Type;
export type ScriptResource = typeof ScriptResourceSchema.Type;
export type ScriptDecision = typeof ScriptDecisionSchema.Type;
export type ScriptEvent = typeof ScriptEventSchema.Type;
