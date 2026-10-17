import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
import type {
  AppBuilderToolPartType,
  ProposeAppPublishOutput,
  ShowAppPreviewOutput,
  TranscriptToolState,
  TryAppPreviewOutput,
} from "@reintersect/database/agentTranscript";
import type { ToolApprovalStatus } from "$lib/components/agents/approvals";

export interface AppBuilderToolPart {
  readonly type: AppBuilderToolPartType;
  readonly toolCallId: string;
  readonly state: TranscriptToolState;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly preliminary?: boolean;
  readonly errorText?: string;
}

export type AppPreviewReady = Extract<ShowAppPreviewOutput, { status: "ready" }>;

export type AppPublishProposal = Extract<ProposeAppPublishOutput, { status: "proposed" }>;

export type AppTryAnswer = Exclude<TryAppPreviewOutput, { status: "failed" }>;

export interface AppTryApprovalPending {
  readonly request: ToolApprovalRequestedOutput;
  readonly status: ToolApprovalStatus;
}

export interface AppBuilderApp {
  readonly appId: string;
  readonly name: string;
  readonly iconAssetId: string | null;
}

export type AppBuilderActivityIcon =
  | "preview"
  | "try"
  | "publish"
  | "repository"
  | "approval"
  | "denied"
  | "expired"
  | "alert";

export interface AppBuilderActivity {
  readonly icon: AppBuilderActivityIcon;
  readonly label: string;
}

export type PublishRequestStatus = "pending" | "approved" | "declined" | "superseded";

export interface PublishRequestSummary {
  readonly status: PublishRequestStatus;
  readonly canDecide: boolean;
  readonly iconAssetId: string | null;
  readonly decidedBy: string | null;
}

export type PublishRequestView =
  | { readonly _tag: "loading" }
  | { readonly _tag: "failed" }
  | { readonly _tag: "hidden" }
  | { readonly _tag: "ready"; readonly request: PublishRequestSummary };
