import type { AgentToolApprovalsResult } from "@reintersect/zero";

export type ToolApprovalStatus = "pending" | "approved" | "denied" | "expired";

export type ToolApprovalDecision = "approve" | "deny";

export type ToolApprovalViewer = "approver" | "observer" | "unknown";

export type ToolApprovalRow = Pick<
  AgentToolApprovalsResult[number],
  "id" | "toolCallId" | "itemIndex" | "memberId" | "status" | "expiresAt"
>;

export type ToolApprovalRowState = Pick<ToolApprovalRow, "status" | "expiresAt">;
