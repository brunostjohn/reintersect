import type { ModelMessage } from "ai";
import { ConnectorExecuteEnvelope } from "@reintersect/database/agentTranscript";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Array, Option, Schema } from "effect";
import { executeModelEnvelope } from "./executeEnvelope";

const modelSafeExecuteOutput = (output: unknown) =>
  Option.map(Schema.decodeUnknownOption(ConnectorExecuteEnvelope)(output), executeModelEnvelope);

const modelText = (output: unknown) => ({
  type: "text" as const,
  value: JSON.stringify(output) ?? "null",
});

export const executeModelOutput = ({ output }: { readonly output: unknown }) =>
  modelText(Option.getOrElse(modelSafeExecuteOutput(output), () => output));

type ToolMessagePart = Extract<ModelMessage, { readonly role: "tool" }>["content"][number];

const replayablePart = (part: ToolMessagePart): ToolMessagePart =>
  part.type === "tool-result" &&
  part.toolName === CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL &&
  part.output.type === "json"
    ? Option.match(modelSafeExecuteOutput(part.output.value), {
        onNone: () => part,
        onSome: (envelope) => ({ ...part, output: modelText(envelope) }),
      })
    : part;

export const replayableModelMessage = (message: ModelMessage): ModelMessage =>
  message.role === "tool"
    ? { ...message, content: Array.map(message.content, replayablePart) }
    : message;
