import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { ConnectorActivityIcon, ConnectorItem, ConnectorProvider } from "@/lib/agents/types";
import {
  Ban,
  BookOpen,
  Clock3,
  MessageCircleQuestionMark,
  PlugZap,
  Search,
  ShieldQuestionMark,
  TriangleAlert,
} from "lucide-react-native";
import { AgentActivityRow } from "@/components/agents/AgentActivityRow";
import { connectorAppName, connectorItemActivity } from "@/lib/agents/connectorItemActivity";
import { ConnectorApprovalCard } from "./ConnectorApprovalCard";
import { ConnectorConnectCard, useMcpConnectionNeeded } from "./ConnectorConnectCard";
import { ConnectorInputCard } from "./ConnectorInputCard";
import { ConnectorMark } from "./ConnectorMark";

const ROW_MARK_SIZE = 16;

const CARD_MARK_SIZE = 32;

const ACTIVITY_GLYPHS: Readonly<Record<ConnectorActivityIcon, LucideIcon>> = {
  provider: PlugZap,
  approval: ShieldQuestionMark,
  input: MessageCircleQuestionMark,
  alert: TriangleAlert,
  ban: Ban,
  clock: Clock3,
  search: Search,
  read: BookOpen,
};

export interface ConnectorItemStepProps {
  item: ConnectorItem;
  provider: ConnectorProvider | undefined;
  sources: readonly WebSearchSource[];
  conversationId: string | undefined;
  detail?: ReactNode;
}

export const ConnectorItemStep = ({
  item,
  provider,
  sources,
  conversationId,
  detail,
}: ConnectorItemStepProps) => {
  const activity = connectorItemActivity({ item, provider, sources });
  const needsConnection = useMcpConnectionNeeded(
    item.status === "connection-required" ? item.connection : undefined,
  );
  const markOf = (size: number) => (
    <ConnectorMark
      source={item.source}
      toolkit={provider?.toolkitSlug ?? item.toolkit}
      iconUrl={provider?.iconUrl}
      size={size}
    />
  );

  const requestCard = () => {
    if (item.status === "approval-requested" && item.approval && conversationId !== undefined)
      return (
        <ConnectorApprovalCard
          key={item.approval.approvalId}
          approval={item.approval}
          conversationId={conversationId}
          mark={markOf(CARD_MARK_SIZE)}
        />
      );
    if (item.status === "input-requested" && item.input)
      return (
        <ConnectorInputCard
          key={item.input.requestId}
          request={item.input}
          mark={markOf(CARD_MARK_SIZE)}
        />
      );
    if (needsConnection && item.connection)
      return (
        <ConnectorConnectCard
          key={item.connection.connectorId}
          connection={item.connection}
          connectorName={connectorAppName(item, provider)}
          mark={markOf(CARD_MARK_SIZE)}
        />
      );

    return undefined;
  };

  return (
    <AgentActivityRow
      testID={`connectorItem-${item.index}`}
      icon={ACTIVITY_GLYPHS[activity.icon]}
      leading={activity.icon === "provider" ? markOf(ROW_MARK_SIZE) : undefined}
      title={activity.label}
      parts={activity.parts}
      failed={activity.failed}
      aside={requestCard()}
    >
      {detail}
    </AgentActivityRow>
  );
};
