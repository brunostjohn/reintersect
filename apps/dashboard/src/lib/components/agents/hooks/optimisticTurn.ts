import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentChat } from "$lib/components/agents/live";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";

export type AgentUserContent = Extract<
  AgentUIMessage["parts"][number],
  { type: "data-userContent" }
>["data"];

interface OptimisticTurn {
  readonly chat: Pick<AgentChat, "messages">;
  readonly userMessageId: string;
  readonly assistantMessageId: string;
}

interface PushOptimisticTurnOptions extends OptimisticTurn {
  readonly content: AgentUserContent;
  readonly startedAt: number;
}

export const pushOptimisticTurn = ({
  chat,
  userMessageId,
  assistantMessageId,
  content,
  startedAt,
}: PushOptimisticTurnOptions) => {
  const userMessage = {
    id: userMessageId,
    role: "user" as const,
    parts: [{ type: "data-userContent" as const, data: content }],
  } satisfies AgentUIMessage;

  const assistantPlaceholder = assistantPlaceholderMessage(
    assistantMessageId,
    startedAt,
  ) satisfies AgentUIMessage;

  chat.messages = [...chat.messages, userMessage, assistantPlaceholder];
};

export const removeOptimisticTurn = ({
  chat,
  userMessageId,
  assistantMessageId,
}: OptimisticTurn) => {
  chat.messages = chat.messages.filter(
    (message) => message.id !== userMessageId && message.id !== assistantMessageId,
  );
};
