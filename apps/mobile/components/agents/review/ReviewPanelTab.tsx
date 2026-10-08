import type { ConversationPanel, PanelTabProps } from "@/components/agents/panel/types";
import { m } from "@reintersect/copy/messages";
import { captureMobileEvent } from "@/lib/analytics";
import { ReviewTab } from "./ReviewTab";

export const openReviewTab = (panel: ConversationPanel) => {
  if (!panel.canAdd("review")) return;
  if (!panel.openTab({ kind: "review", title: m.agents_review_tab_label() })) return;

  captureMobileEvent("agent_review_opened", {
    conversation_id: panel.conversationId,
    agent_kind: panel.conversationType,
  });
};

export const ReviewPanelTab = ({ tab, panel, active }: PanelTabProps) => (
  <ReviewTab
    conversationId={tab.conversationId}
    conversationType={panel.conversationType}
    canWrite={panel.canWrite}
    active={active}
  />
);
