import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import {
  type ClientToolName,
  type ClientTools,
  clientTools,
} from "@reintersect/background-jobs/ai/clientTools";
import { isMoreAdvanced } from "$lib/components/agents/model";

const TOOL_PREFIX = "tool-";

interface UseClientToolsInputs {
  chat: Chat<AgentUIMessage>;
  messagesFromZero: AgentUIMessage[];
  isGenerating: boolean;
}

type AgentUIMessagePart = AgentUIMessage["parts"][number];

export type PendingClientToolPart = Extract<
  AgentUIMessagePart,
  { type: `tool-${ClientToolName}`; state: "input-available" }
>;

export type PendingClientTool = {
  [K in ClientToolName]: {
    toolName: K;
    toolCallId: string;
    messageId: string;
    input: ClientTools[K]["input"];
    submit: (output: ClientTools[K]["output"]) => Promise<void>;
    skip: (output: ClientTools[K]["output"]) => Promise<void>;
  };
}[ClientToolName];

export const isPendingClientToolPart = (part: AgentUIMessagePart): part is PendingClientToolPart =>
  part.type.startsWith(TOOL_PREFIX) &&
  part.type.slice(TOOL_PREFIX.length) in clientTools &&
  "state" in part &&
  part.state === "input-available";

export class ClientToolsState {
  readonly #inputs: () => UseClientToolsInputs;

  #dismissedToolCallId = $state<string | null>(null);

  readonly #lastMessage = $derived.by(() => {
    const { chat, messagesFromZero } = this.#inputs();
    const lastFromChat = chat.messages.at(-1);
    const lastFromZero = messagesFromZero.at(-1);

    if (lastFromChat === undefined) return lastFromZero;
    if (lastFromZero === undefined) return lastFromChat;
    if (lastFromChat.id === lastFromZero.id) {
      return isMoreAdvanced(lastFromZero, lastFromChat) ? lastFromZero : lastFromChat;
    }
    if (chat.status === "streaming" || chat.status === "submitted") return lastFromChat;

    return chat.messages.some((message) => message.id === lastFromZero.id)
      ? lastFromChat
      : lastFromZero;
  });

  readonly #pendingPart = $derived.by(() => {
    if (this.#inputs().isGenerating) return undefined;

    const lastMessage = this.#lastMessage;

    if (lastMessage?.role !== "assistant") return undefined;

    return lastMessage.parts.find(isPendingClientToolPart);
  });

  constructor(inputs: () => UseClientToolsInputs) {
    this.#inputs = inputs;
  }

  get pending(): PendingClientTool | undefined {
    const part = this.#pendingPart;

    if (part === undefined) return undefined;

    const messageId = this.#lastMessage?.id;

    if (messageId === undefined) return undefined;

    const { chat, messagesFromZero } = this.#inputs();
    const toolName = part.type.slice(TOOL_PREFIX.length) as ClientToolName;

    const recordOutput = async (output: ClientTools[ClientToolName]["output"]) => {
      const chatContainsPendingCall = chat.messages.some((message) =>
        message.parts.some(
          (messagePart) =>
            "toolCallId" in messagePart && messagePart.toolCallId === part.toolCallId,
        ),
      );

      if (!chatContainsPendingCall) {
        chat.messages = $state.snapshot(messagesFromZero) as AgentUIMessage[];
      }

      await chat.addToolOutput({
        tool: toolName,
        toolCallId: part.toolCallId,
        output,
      } as Parameters<Chat<AgentUIMessage>["addToolOutput"]>[0]);
    };

    return {
      toolName,
      toolCallId: part.toolCallId,
      messageId,
      input: part.input,
      submit: async (output: ClientTools[ClientToolName]["output"]) => {
        await recordOutput(output);
        await chat.sendMessage(undefined, {
          body: {
            clientToolResult: { messageId, toolCallId: part.toolCallId, toolName, output },
          },
        });
      },
      skip: recordOutput,
    } as PendingClientTool;
  }

  get promptBlocked() {
    const part = this.#pendingPart;

    return part !== undefined && part.toolCallId !== this.#dismissedToolCallId;
  }

  get promptBlockedBy(): ClientToolName | undefined {
    return this.promptBlocked ? this.pending?.toolName : undefined;
  }

  dismiss() {
    this.#dismissedToolCallId = this.#pendingPart?.toolCallId ?? null;
  }
}

export const useClientTools = (inputs: () => UseClientToolsInputs) => new ClientToolsState(inputs);
