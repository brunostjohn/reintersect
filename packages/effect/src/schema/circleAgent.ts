import { Schema } from "effect";

export {
  CIRCLE_AGENT_ACTOR_ID,
  CIRCLE_AGENT_DISPLAY_NAME,
} from "@reintersect/database/circleAgent";
export const CIRCLE_AGENT_FLAG = "circle-agent";

export const CircleAgentTriggerModeSchema = Schema.Literal(
  "explicit",
  "implicit",
  "runReport",
  "proactive",
  "overlap",
  "routine",
  "watch",
);

export type CircleAgentTriggerMode = typeof CircleAgentTriggerModeSchema.Type;

export const ProactiveSceneSchema = Schema.Literal(
  "reopens",
  "who_knows",
  "triage",
  "call_recall",
  "follow_up",
  "stuck",
);

export type ProactiveScene = typeof ProactiveSceneSchema.Type;

export const ProactiveLaneSchema = Schema.Literal("ambient", "sweep");

export type ProactiveLane = typeof ProactiveLaneSchema.Type;

export const CircleAgentOriginSchema = Schema.Union(
  Schema.TaggedStruct("Member", {
    memberId: Schema.String,
    userId: Schema.String,
  }),
  Schema.TaggedStruct("Proactive", {
    lane: ProactiveLaneSchema,
    scene: ProactiveSceneSchema,
    detectionId: Schema.String,
    anchorMessageId: Schema.NullOr(Schema.String),
    connectionMemberId: Schema.NullOr(Schema.String),
  }),
  Schema.TaggedStruct("Overlap", {
    detectionId: Schema.String,
    homePostId: Schema.String,
    otherPostId: Schema.String,
  }),
  Schema.TaggedStruct("Routine", {
    routineId: Schema.String,
    plannedAt: Schema.Number,
  }),
  Schema.TaggedStruct("Watch", {
    watchId: Schema.String,
    hitIds: Schema.Array(Schema.String),
  }),
);

export type CircleAgentOrigin = typeof CircleAgentOriginSchema.Type;
