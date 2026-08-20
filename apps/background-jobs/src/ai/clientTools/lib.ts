import type { InferToolInput, Tool, UIMessageChunk } from "ai";
import { Effect } from "effect";

type ToolInputAvailableChunk = Extract<UIMessageChunk, { type: "tool-input-available" }>;

interface ClientToolHandlerOptions<TOOL extends Tool, A, E, R> {
  toolName: string;
  tool: TOOL;
  handler: (input: InferToolInput<TOOL>, chunk: ToolInputAvailableChunk) => Effect.Effect<A, E, R>;
}

export const createClientToolHandler =
  <TOOL extends Tool, A, E, R>({ toolName, handler }: ClientToolHandlerOptions<TOOL, A, E, R>) =>
  (chunk: UIMessageChunk) =>
    chunk.type === "tool-input-available" && chunk.toolName === toolName
      ? Effect.asVoid(handler(chunk.input as InferToolInput<TOOL>, chunk))
      : Effect.void;
