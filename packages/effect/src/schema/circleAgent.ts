import { Schema } from "effect";

export {
  CIRCLE_AGENT_ACTOR_ID,
  CIRCLE_AGENT_DISPLAY_NAME,
} from "@reintersect/database/circleAgent";
export const CIRCLE_AGENT_FLAG = "circle-agent";

export const CircleAgentTriggerModeSchema = Schema.Literal("explicit", "implicit");

export type CircleAgentTriggerMode = typeof CircleAgentTriggerModeSchema.Type;
