import type { ReactNode } from "react";
import type { ConversationPanel } from "./types";
import { ConversationPanelSheet } from "./ConversationPanelSheet";
import { AgentPanelContext } from "./panelContext";

interface AgentConversationPanelProps {
  panel: ConversationPanel;
  title: string;
  children: ReactNode;
}

export const AgentConversationPanel = ({ panel, title, children }: AgentConversationPanelProps) => (
  <AgentPanelContext.Provider value={panel.enabled ? panel : undefined}>
    {children}
    {panel.enabled ? <ConversationPanelSheet panel={panel} title={title} /> : null}
  </AgentPanelContext.Provider>
);
