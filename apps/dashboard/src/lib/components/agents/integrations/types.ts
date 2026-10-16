import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
import type { McpInputRequestedOutput } from "@reintersect/background-jobs/ai/integrations";
import type { TranscriptToolState } from "@reintersect/database/agentTranscript";
import type { ToolApprovalRow, ToolApprovalStatus } from "$lib/components/agents/approvals/types";

export interface IntegrationToolPart {
  readonly type: string;
  readonly toolCallId: string;
  readonly state: TranscriptToolState;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly preliminary?: boolean;
  readonly errorText?: string;
}

export type IntegrationToolKind =
  | { readonly kind: "insert"; readonly slug: string; readonly blockType: string }
  | {
      readonly kind: "action";
      readonly slug: string;
      readonly blockType: string;
      readonly action: string;
    }
  | { readonly kind: "mcp"; readonly slug: string; readonly tool: string };

export type IntegrationActivityIcon =
  | "block"
  | "action"
  | "server"
  | "approval"
  | "approved"
  | "denied"
  | "expired"
  | "alert";

export interface IntegrationActivity {
  readonly icon: IntegrationActivityIcon;
  readonly label: string;
}

export type IntegrationNoticeTone = "success" | "warning" | "danger" | "info" | "neutral";

export type McpInputStatus = "pending" | "sent" | "skipped" | "expired";

export type McpInputViewer = "requester" | "observer";

export interface IntegrationRequestApp {
  readonly appId: string;
  readonly iconAssetId: string | null;
}

export interface McpConnectionRequestView {
  readonly connectorId: string;
  readonly connectorName: string | undefined;
  readonly requiredScope: string | undefined;
  readonly app: IntegrationRequestApp | undefined;
}

export interface IntegrationRequestView {
  readonly row: ToolApprovalRow | undefined;
  readonly approvalRequest: ToolApprovalRequestedOutput | undefined;
  readonly approval: { readonly status: ToolApprovalStatus } | undefined;
  readonly approvalApp: IntegrationRequestApp | undefined;
  readonly inputRequest: McpInputRequestedOutput | undefined;
  readonly connectorApp: IntegrationRequestApp | undefined;
  readonly connection?: McpConnectionRequestView | undefined;
  readonly nowMs: number;
}
