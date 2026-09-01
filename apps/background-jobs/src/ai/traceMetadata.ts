import type { AgentUIMessage } from "#exports/ai/index";
import { Option, Schema } from "effect";

const TraceMetadata = Schema.Struct({
  metadata: Schema.optional(Schema.Struct({ traceId: Schema.optional(Schema.String) })),
});

const decodeTraceMetadata = Schema.decodeUnknownOption(TraceMetadata);

export const withTraceId = (message: AgentUIMessage, traceId: string): AgentUIMessage => ({
  ...message,
  metadata: { ...message.metadata, traceId },
});

export const traceIdOf = (message: unknown) =>
  Option.flatMapNullable(decodeTraceMetadata(message), (decoded) => decoded.metadata?.traceId);
