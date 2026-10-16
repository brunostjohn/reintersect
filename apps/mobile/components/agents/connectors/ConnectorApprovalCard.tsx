import type { ReactNode } from "react";
import type {
  ConnectorItemApproval,
  ToolApprovalDecision,
  ToolApprovalStatus,
} from "@/lib/agents/types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { Icon } from "@/components/native/Icon";
import {
  approvalStatusOf,
  approvalViewerOf,
  decideFailureLine,
  outcomeStatusOf,
} from "@/lib/agents/connectorDecisions";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { showToast } from "@/lib/toast";
import { ConnectorApprovalArguments } from "./ConnectorApprovalArguments";
import { ConnectorDeadline, ConnectorResolvedLine } from "./ConnectorCardParts";
import { useDecideApproval } from "./useConnectorDecisions";
import { useNowWhile } from "./useNowWhile";

const RESOLVED_LINES = {
  approved: () => m.agent_approvals_status_approved(),
  denied: () => m.agent_approvals_status_denied(),
  expired: () => m.agent_approvals_status_expired(),
} as const;

export interface ConnectorApprovalCardProps {
  approval: ConnectorItemApproval;
  conversationId: string;
  mark: ReactNode;
}

export const ConnectorApprovalCard = ({
  approval,
  conversationId,
  mark,
}: ConnectorApprovalCardProps) => {
  const { approvalId, summary, expiresAt } = approval;
  const myMemberId = useMyMemberId();
  const [rows] = useQuery(queries.agentToolApprovals.forConversation({ conversationId }));
  const [decided, setDecided] = useState<ToolApprovalStatus>();
  const row = Option.getOrUndefined(Array.findFirst(rows ?? [], ({ id }) => id === approvalId));
  const nowMs = useNowWhile(
    decided === undefined && (row === undefined || row.status === "Pending"),
  );
  const status = approvalStatusOf({ row, expiresAt, nowMs });
  const shown = status === "pending" ? (decided ?? status) : status;
  const viewer = approvalViewerOf(row, myMemberId);
  const decision = useDecideApproval(approvalId, {
    onSuccess: (outcome) => setDecided(outcomeStatusOf(outcome.status)),
    onError: (error) => {
      setDecided(undefined);
      showToast({ kind: "error", title: decideFailureLine(error) });
    },
  });

  const choose = (choice: ToolApprovalDecision) => {
    if (viewer !== "approver" || shown !== "pending") return;
    haptics.tap();
    setDecided(choice === "approve" ? "approved" : "denied");
    decision.mutate({ approvalId, decision: choice });
  };

  return (
    <View testID="connectorApprovalCard" className="gap-3 rounded-2xl bg-muted/40 p-3">
      <View className="flex-row items-center gap-2.5">
        {mark}
        <View className="min-w-0 flex-1">
          <Text numberOfLines={2} className="font-medium text-foreground text-subhead">
            {summary.toolTitle}
          </Text>
          <Text numberOfLines={1} className="text-footnote text-muted-foreground">
            {summary.appName}
          </Text>
        </View>
        {summary.destructive ? (
          <View className="flex-row items-center gap-1 rounded-full border border-destructive/30 px-2 py-0.5">
            <Icon icon={TriangleAlert} size={11} tone="destructive" />
            <Text className="font-medium text-[11px] text-destructive">
              {m.agent_approvals_destructive()}
            </Text>
          </View>
        ) : null}
      </View>
      <Text className="text-foreground/90 text-subhead">{summary.summary}</Text>
      {summary.arguments.length > 0 ? (
        <ConnectorApprovalArguments entries={summary.arguments} />
      ) : null}
      {shown === "pending" ? (
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <ConnectorDeadline
            remainingMs={expiresAt - nowMs}
            note={viewer === "observer" ? m.agent_approvals_approver_only() : undefined}
          />
          {viewer === "approver" ? (
            <View className="ml-auto flex-row items-center gap-2">
              <AgentPill
                testID="connectorApprovalDeny"
                tone="outline"
                label={m.agent_approvals_deny()}
                onPress={() => choose("deny")}
              />
              <AgentPill
                testID="connectorApprovalApprove"
                tone={summary.destructive ? "destructive" : "primary"}
                label={m.agent_approvals_approve()}
                onPress={() => choose("approve")}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <ConnectorResolvedLine status={shown} label={RESOLVED_LINES[shown]()} />
      )}
    </View>
  );
};
