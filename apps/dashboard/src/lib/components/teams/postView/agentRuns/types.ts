import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { ConversationTurnStateSource } from "@reintersect/zero/helpers";
import type { ToolApprovalRow } from "$lib/components/agents/approvals";
import type { ConnectorItemView } from "$lib/components/agents/parts/types";

export type ExecuteRun = NonNullable<
  QueryResultType<typeof queries.ai.conversationsForPost>
>[number];

export type AgentRunActivityInput = Pick<
  ExecuteRun,
  "id" | "conversationType" | "createdAt" | "assistantMessages" | "toolApprovals"
> &
  ConversationTurnStateSource;

export type RunPhase = "queued" | "running" | "awaiting" | "failed" | "settled";

export type RunWaitingApproval = Pick<ToolApprovalRow, "id" | "status" | "expiresAt">;

export type RunWait =
  | { readonly kind: "item"; readonly item: ConnectorItemView }
  | { readonly kind: "approval" };
