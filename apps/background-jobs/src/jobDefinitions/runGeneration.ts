import type { AgentUIMessage } from "#exports/ai/index";
import {
  ConversationTypeSchema,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { ClientToolResultSchema } from "#ai/clientTools/index.client";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const POSTHOG_SESSION_ID_MAX_LENGTH = 128;

export const RunGenerationDefinition = defineJob({
  id: "run-generation",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    memberId: Schema.String,
    newUiMessage: Schema.optional(ValidUIMessage<AgentUIMessage>()),
    continuationTaskIds: Schema.optional(Schema.Array(Schema.String).pipe(Schema.minItems(1))),
    continuationRequestedAt: Schema.optional(Schema.Date),
    initiationId: Schema.optional(Schema.String),
    queuedMessageId: Schema.optional(Schema.String),
    chatId: Schema.String,
    conversationType: ConversationTypeSchema,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    streamId: Schema.String,
    eventId: Schema.optional(UlidSchema),
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
    assistantMessageId: Schema.optional(Cuid2Schema),
    assistantEventId: Schema.optional(UlidSchema),
    clientToolResult: Schema.optional(ClientToolResultSchema),
    posthogSessionId: Schema.optional(
      Schema.String.pipe(Schema.maxLength(POSTHOG_SESSION_ID_MAX_LENGTH)),
    ),
  }),
});
