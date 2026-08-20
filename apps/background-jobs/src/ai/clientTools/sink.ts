import type { UIMessageChunk } from "ai";
import { Effect, Sink } from "effect";
import { handleClientTools } from "#ai/clientTools/index";

// biome-ignore lint: not that kind of foreach
export const clientToolsSink = Sink.forEach((chunk: UIMessageChunk) =>
  Effect.forEach(handleClientTools, (handle) => handle(chunk), { discard: true }),
);
