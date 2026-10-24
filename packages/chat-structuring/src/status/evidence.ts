import { Schema } from "effect";
import { ActSchema, ConfidenceSchema, IdSchema, StatusPhaseSchema } from "#contract/index";
import { InferablePhaseSchema } from "./phases.ts";

const AtMsSchema = Schema.Number.pipe(Schema.nonNegative());

export const OpenedEvidenceSchema = Schema.TaggedStruct("Opened", { atMs: AtMsSchema });

export const MessageEvidenceSchema = Schema.TaggedStruct("Message", {
  atMs: AtMsSchema,
  authorId: IdSchema,
  acts: Schema.Array(ActSchema),
  addressedTo: Schema.Array(IdSchema),
});

export const ReactionEvidenceSchema = Schema.TaggedStruct("Reaction", {
  atMs: AtMsSchema,
  actorId: IdSchema,
});

export const HandoffEvidenceSchema = Schema.TaggedStruct("Handoff", {
  atMs: AtMsSchema,
  fromId: IdSchema,
  toIds: Schema.Array(IdSchema),
});

export const WorkEvidenceSchema = Schema.TaggedStruct("Work", {
  atMs: AtMsSchema,
  workId: IdSchema,
  source: Schema.Literal("agentRun", "pullRequest", "linear"),
  state: Schema.Literal("started", "succeeded", "failed"),
});

export const DecisionEvidenceSchema = Schema.TaggedStruct("DecisionPublished", {
  atMs: AtMsSchema,
  decisionId: IdSchema,
});

export const InferenceEvidenceSchema = Schema.TaggedStruct("Inference", {
  atMs: AtMsSchema,
  evidenceAtMs: AtMsSchema,
  source: Schema.Literal("chat", "call"),
  phase: InferablePhaseSchema,
  waitingOn: Schema.Array(IdSchema),
  waitingOnRoom: Schema.Boolean,
  evidenceMessageIds: Schema.Array(IdSchema),
  confidence: ConfidenceSchema,
});

export const OverrideEvidenceSchema = Schema.TaggedStruct("Override", {
  atMs: AtMsSchema,
  actorId: IdSchema,
  phase: StatusPhaseSchema,
  waitingOn: Schema.Array(IdSchema),
});

export const SweepEvidenceSchema = Schema.TaggedStruct("Sweep", {
  atMs: AtMsSchema,
  engaged: Schema.Boolean,
});

export const StatusEvidenceSchema = Schema.Union(
  OpenedEvidenceSchema,
  MessageEvidenceSchema,
  ReactionEvidenceSchema,
  HandoffEvidenceSchema,
  WorkEvidenceSchema,
  DecisionEvidenceSchema,
  InferenceEvidenceSchema,
  OverrideEvidenceSchema,
  SweepEvidenceSchema,
);

export type StatusEvidence = typeof StatusEvidenceSchema.Type;
export type MessageEvidence = typeof MessageEvidenceSchema.Type;
export type ReactionEvidence = typeof ReactionEvidenceSchema.Type;
export type InferenceEvidence = typeof InferenceEvidenceSchema.Type;
export type OverrideEvidence = typeof OverrideEvidenceSchema.Type;
export type WorkEvidence = typeof WorkEvidenceSchema.Type;
export type SweepEvidence = typeof SweepEvidenceSchema.Type;
