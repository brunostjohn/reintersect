import { createContext, useContext } from "react";

export interface AgentMarkdownSend {
  canSend: boolean;
  sendText: (text: string) => void;
}

export const AgentMarkdownSendContext = createContext<AgentMarkdownSend | undefined>(undefined);

export const useAgentMarkdownSend = () => useContext(AgentMarkdownSendContext);
