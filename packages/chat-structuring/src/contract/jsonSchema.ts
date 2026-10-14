import type { Schema } from "effect";
import { JSONSchema, Record } from "effect";
import { CandidateCardSchema } from "./candidates.ts";
import { ConversationCardSchema, StatusSetSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import { STRUCTURING_CONTRACT_VERSION, STRUCTURING_TASK_SCHEMAS } from "./tasks.ts";

export const CONTRACT_SCHEMA_PATH = "schemas/contract.schema.json";

interface TaskSchemas {
  readonly input: Schema.Schema.Any;
  readonly output: Schema.Schema.Any;
}

export const CONTRACT_JSON_SCHEMAS = {
  shapes: {
    ChatMessage: JSONSchema.make(ChatMessageSchema),
    ConversationCard: JSONSchema.make(ConversationCardSchema),
    CandidateCard: JSONSchema.make(CandidateCardSchema),
    StatusSet: JSONSchema.make(StatusSetSchema),
  },
  tasks: Record.map(STRUCTURING_TASK_SCHEMAS, ({ input, output }: TaskSchemas) => ({
    input: JSONSchema.make(input),
    output: JSONSchema.make(output),
  })),
};

export const renderContractSchemas = () =>
  `${JSON.stringify({ version: STRUCTURING_CONTRACT_VERSION, ...CONTRACT_JSON_SCHEMAS }, null, 2)}\n`;
