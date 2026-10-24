import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import { CredentialOwner, validateModelSelection } from "@reintersect/effect/services";
import { Effect } from "effect";

export interface ValidateAgentOptions {
  modelProvider: ModelProvider;
  userId: string;
  modelId: string;
  reasoningEffort?: ReasoningEffort;
}

export const validateOptions = Effect.fn("ai.validateOptions")(
  ({ modelProvider, userId, modelId, reasoningEffort }: ValidateAgentOptions) =>
    validateModelSelection({
      modelProvider,
      owner: CredentialOwner.User({ userId }),
      modelId,
      reasoningEffort,
    }),
);
