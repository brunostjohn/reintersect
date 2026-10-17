import type { ReactNode } from "react";
import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { PaneWhy } from "./paneContext";
import type { PaneDecision } from "./paneRows";
import { m } from "@reintersect/copy/messages";
import { View } from "react-native";
import { StatusChip } from "@/components/chat/rows/StatusChip";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { PaneDecisionJump } from "./PaneDecisionJump";

export interface PaneStatusSlotProps {
  card: ConversationCard;
  decision: PaneDecision | null;
  decisionJump: (() => void) | null;
  reason: ReactNode;
  compact?: boolean;
  onWhy: (why: PaneWhy) => void;
}

export const PaneStatusSlot = ({
  card,
  decision,
  decisionJump,
  reason,
  compact = false,
  onWhy,
}: PaneStatusSlotProps) => {
  if (reason) return <View className="min-w-0 shrink">{reason}</View>;

  if (decision !== null && card.status.phase === "decided") {
    return (
      <PaneDecisionJump
        decision={decision}
        label={statusChipLabel(card.status)}
        onJump={decisionJump}
        className={compact ? "ms-0 h-6 px-1" : undefined}
      />
    );
  }

  return (
    <StatusChip
      status={card.status}
      size="row"
      onPress={(status) =>
        onWhy({ label: m.circle_chat_status_why_label(), status, cited: status.why })
      }
    />
  );
};
