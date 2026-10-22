import {
  ConversationTypeSchema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CompactConversationDefinition = defineJob({
  id: "compact-conversation",
  payload: Schema.Struct({
    chatId: Schema.String,
    memberId: Schema.String,
    systemEventId: Schema.String,
    conversationType: ConversationTypeSchema,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
  }),
});
