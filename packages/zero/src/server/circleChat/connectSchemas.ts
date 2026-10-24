import {
  CircleStatusStateSchema,
  ConversationChangeSourceSchema,
  ConversationPhaseSchema,
  ConversationStatusCauseSchema,
  MessageFilingSchema,
} from "@reintersect/effect/schema";
import { Schema } from "effect";

const TeamScopedSchema = { teamId: Schema.String };

export const MirroredStatusChangeSchema = Schema.Struct({
  id: Schema.String,
  fromPhase: Schema.NullOr(ConversationPhaseSchema),
  toPhase: ConversationPhaseSchema,
  fromStatusId: Schema.NullOr(Schema.String),
  toStatusId: Schema.NullOr(Schema.String),
  source: ConversationChangeSourceSchema,
  cause: Schema.NullOr(ConversationStatusCauseSchema),
  why: Schema.NullOr(Schema.String),
  whyMessageId: Schema.NullOr(Schema.String),
  evidenceMessageIds: Schema.Array(Schema.String),
  waitingOnRoom: Schema.Boolean,
  evidenceAt: Schema.Int,
  createdAt: Schema.Int,
});

export type MirroredStatusChange = typeof MirroredStatusChangeSchema.Type;

export const MirroredOpenQuestionSchema = Schema.Struct({
  messageId: Schema.String,
  askedBy: Schema.String,
  addressedTo: Schema.Array(Schema.String),
});

export const MirroredCardSchema = Schema.Struct({
  titleText: Schema.String,
  titleSource: ConversationChangeSourceSchema,
  phase: ConversationPhaseSchema,
  circleStatusId: Schema.NullOr(Schema.String),
  phaseSource: ConversationChangeSourceSchema,
  phaseChangedAt: Schema.Int,
  whereStands: Schema.NullOr(Schema.String),
  lineShown: Schema.Boolean,
  waitingWhy: Schema.NullOr(Schema.String),
  waitingOnRoom: Schema.Boolean,
  agreedStatement: Schema.NullOr(Schema.String),
  agreedMessageId: Schema.NullOr(Schema.String),
  agreedEvidenceMessageIds: Schema.Array(Schema.String),
  agreedAt: Schema.NullOr(Schema.Int),
  agreedProposalScore: Schema.NullOr(Schema.Number),
  engaged: Schema.Boolean,
  openQuestions: Schema.Array(MirroredOpenQuestionSchema),
  lastMessageAt: Schema.Int,
  revision: Schema.Int,
  mergedIntoPostId: Schema.NullOr(Schema.String),
  statusChanges: Schema.Array(MirroredStatusChangeSchema),
});

export type MirroredCard = typeof MirroredCardSchema.Type;

export const MirrorConversationArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  objectId: Schema.String,
  peerId: Schema.String,
  replicaId: Schema.String,
  titleText: Schema.String,
  titleSource: ConversationChangeSourceSchema,
  createdAt: Schema.Int,
  card: Schema.NullOr(MirroredCardSchema),
});

export const MirrorCardArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  card: MirroredCardSchema,
});

export const MirrorFilingArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  messageId: Schema.String,
  toPostId: Schema.NullOr(Schema.String),
  filing: MessageFilingSchema,
});

export const MirroredCircleStatusSchema = Schema.Struct({
  id: Schema.String,
  phase: ConversationPhaseSchema,
  label: Schema.String,
  icon: Schema.NullOr(Schema.String),
  state: CircleStatusStateSchema,
  examplePostIds: Schema.Array(Schema.String),
  position: Schema.Int,
  reviewedAt: Schema.NullOr(Schema.Int),
  createdAt: Schema.Int,
});

export type MirroredCircleStatus = typeof MirroredCircleStatusSchema.Type;

export const MirrorCircleStatusArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  status: MirroredCircleStatusSchema,
  correction: Schema.Boolean,
});

export const ApplyFilingCorrectionArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  messageId: Schema.String,
  toPostId: Schema.NullOr(Schema.String),
  correctionId: Schema.String,
  actorId: Schema.String,
});

const RenameCorrectionSchema = Schema.Struct({
  titleText: Schema.String,
  correctionId: Schema.String,
});

const StatusCorrectionSchema = Schema.Struct({
  phase: ConversationPhaseSchema,
  circleStatusId: Schema.NullOr(Schema.String),
  changeId: Schema.String,
  correctionId: Schema.String,
});

const MergeCorrectionSchema = Schema.Struct({
  mergedIntoPostId: Schema.NullOr(Schema.String),
  correctionId: Schema.String,
});

export const ApplyCardCorrectionArgsSchema = Schema.Struct({
  ...TeamScopedSchema,
  postId: Schema.String,
  actorId: Schema.String,
  rename: Schema.NullOr(RenameCorrectionSchema),
  status: Schema.NullOr(StatusCorrectionSchema),
  merge: Schema.NullOr(MergeCorrectionSchema),
});
