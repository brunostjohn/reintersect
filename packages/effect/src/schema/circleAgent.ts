import { Schema } from "effect";

export const CIRCLE_AGENT_ACTOR_ID = "reintersect";
export const CIRCLE_AGENT_DISPLAY_NAME = "Reintersect";
export const CIRCLE_AGENT_FLAG = "circle-agent";

export const CircleAgentTriggerModeSchema = Schema.Literal("explicit", "implicit");

export type CircleAgentTriggerMode = typeof CircleAgentTriggerModeSchema.Type;
