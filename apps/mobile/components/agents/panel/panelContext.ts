import type { ConversationPanel } from "./types";
import { createContext, useContext } from "react";

export const AgentPanelContext = createContext<ConversationPanel | undefined>(undefined);

export const useAgentPanel = () => useContext(AgentPanelContext);
