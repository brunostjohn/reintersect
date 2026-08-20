import { Schema } from "effect";

export const AgentMessageFeedbackRating = Schema.Literal("Up", "Down");
export type AgentMessageFeedbackRating = Schema.Schema.Type<typeof AgentMessageFeedbackRating>;
