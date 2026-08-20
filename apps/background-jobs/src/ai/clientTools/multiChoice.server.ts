import { Effect } from "effect";
import { createClientToolHandler } from "#ai/clientTools/lib";
import { multiChoice } from "#ai/clientTools/multiChoice.client";

export const handleMultiChoice = createClientToolHandler({
  toolName: "multiChoice",
  tool: multiChoice,
  handler: () => Effect.void,
});
