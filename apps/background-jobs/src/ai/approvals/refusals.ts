import type { AgentToolApprovalStatus } from "@reintersect/database/generatedClient";
import type { ToolApprovalRefusal, ToolApprovalRefusedOutput } from "./types";
import { Match } from "effect";

export const TOOL_APPROVAL_REFUSAL_MESSAGES: Record<ToolApprovalRefusal, string> = {
  denied:
    "The member denied this action, so it did not run. Do not try it again unless they ask you to.",
  expired:
    "The member did not answer the approval request in time, so this action did not run. Ask them before you try it again.",
  "not-repeated":
    "This action was already decided earlier in the conversation, so it did not run again. Check whether it took effect before you try it again.",
};

export const UNATTENDED_APPROVAL_MESSAGE =
  "This tool needs the member's approval, which isn't available in this run.";

export const refusalFor = (status: AgentToolApprovalStatus): ToolApprovalRefusal =>
  Match.value(status).pipe(
    Match.when("Denied", () => "denied" as const),
    Match.when("Expired", () => "expired" as const),
    Match.whenOr("Approved", "Pending", () => "not-repeated" as const),
    Match.exhaustive,
  );

export const refusedOutputOf = (
  approvalId: string,
  status: AgentToolApprovalStatus,
): ToolApprovalRefusedOutput => {
  const refusal = refusalFor(status);

  return { status: refusal, approvalId, message: TOOL_APPROVAL_REFUSAL_MESSAGES[refusal] };
};
