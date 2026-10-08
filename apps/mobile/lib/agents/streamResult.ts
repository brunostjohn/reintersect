import type { Chat } from "@ai-sdk/react";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

interface AgentStreamOperationOptions {
  chat: Chat<AgentUIMessage>;
  messagesBefore: AgentUIMessage[];
  run: () => Promise<void>;
}

export const awaitAgentStreamOperation = async ({
  chat,
  messagesBefore,
  run,
}: AgentStreamOperationOptions) => {
  try {
    await run();
    if (chat.status === "error") throw chat.error ?? new Error("Agent stream request failed");
  } catch (error) {
    chat.messages = messagesBefore;
    chat.clearError();
    throw error;
  }
};
