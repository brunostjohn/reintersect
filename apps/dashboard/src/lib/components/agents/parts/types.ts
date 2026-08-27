import type { Chat } from "@ai-sdk/svelte";
import type { AgentDataParts, AgentUIMessage, AllTools } from "@reintersect/background-jobs/ai";
import type { ClientToolName, ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import type { UIMessagePart } from "ai";

export type AllParts = UIMessagePart<AgentDataParts, AllTools>;
export type AllPartNames = AllParts["type"];
export type PartByType<T extends AllPartNames> = Extract<AllParts, { type: T }>;

export type ChainPartName =
  | "reasoning"
  | "tool-multiChoice"
  | "tool-createConnection"
  | "tool-COMPOSIO_SEARCH_TOOLS"
  | "tool-COMPOSIO_MULTI_EXECUTE_TOOL"
  | "tool-COMPOSIO_REMOTE_WORKBENCH";

export type ChainPart = PartByType<ChainPartName>;

export interface IndexedChainPart {
  part: ChainPart;
  partIndex: number;
}

export type ChainPartProps<T extends ChainPartName> = {
  part: PartByType<T>;
  isLast: boolean;
  shimmer: boolean;
  interactive?: boolean;
};

export type PartProps<T extends AllPartNames> = {
  part: PartByType<T>;
  partIndex: number;
  chat: Chat<AgentUIMessage>;
  isLastMessage: boolean;
  renderedFrom: "chat" | "zero";
  messages: AgentUIMessage[];
};

export type ClientToolProps<T extends ClientToolName> = {
  input: ClientTools[T]["input"];
  submit: (output: ClientTools[T]["output"]) => Promise<void>;
  skip: (output: ClientTools[T]["output"]) => Promise<void>;
  chatId: string;
  messageId: string;
  toolCallId: string;
  startedByMe: boolean;
};
