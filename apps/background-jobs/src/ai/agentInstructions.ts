import { ModelProvider } from "@reintersect/database";

export type AgentProviderInstructions =
  | { codexAdapter: string; stream: undefined }
  | { codexAdapter: undefined; stream: string };

export const routeAgentInstructions = (
  modelProvider: ModelProvider,
  instructions: string,
): AgentProviderInstructions =>
  modelProvider === ModelProvider.OpenAICodex
    ? { codexAdapter: instructions, stream: undefined }
    : { codexAdapter: undefined, stream: instructions };
