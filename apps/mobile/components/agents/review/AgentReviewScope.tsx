import type { ReactNode } from "react";
import type { ConversationPanel } from "@/components/agents/panel/types";
import { openReviewTab } from "./ReviewPanelTab";
import { ReviewCommentsProvider } from "./reviewComments";

interface AgentReviewScopeProps {
  readonly panel: ConversationPanel;
  readonly children: ReactNode;
}

export const AgentReviewScope = ({ panel, children }: AgentReviewScopeProps) => (
  <ReviewCommentsProvider
    conversationId={panel.conversationId}
    conversationType={panel.conversationType}
    onReveal={() => openReviewTab(panel)}
  >
    {children}
  </ReviewCommentsProvider>
);
