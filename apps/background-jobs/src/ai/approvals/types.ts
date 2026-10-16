import type { ConversationType } from "@reintersect/database/browser";
import { IntegrationBlockAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { BlockUiEnvelopeSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { Schema } from "effect";

export const ToolApprovalArgument = Schema.Struct({
  label: Schema.String,
  value: Schema.String,
});

export type ToolApprovalArgument = typeof ToolApprovalArgument.Type;

export const ToolApprovalSummary = Schema.Struct({
  appName: Schema.String,
  appId: Schema.optional(Schema.String),
  connectorId: Schema.optional(Schema.String),
  toolTitle: Schema.String,
  summary: Schema.String,
  arguments: Schema.Array(ToolApprovalArgument),
  destructive: Schema.Boolean,
  preview: Schema.optional(BlockUiEnvelopeSchema),
  previewBlock: Schema.optional(IntegrationBlockAttrsSchema),
});

export type ToolApprovalSummary = typeof ToolApprovalSummary.Type;

export const ToolApprovalRequestedOutput = Schema.Struct({
  ...ToolApprovalSummary.fields,
  status: Schema.Literal("approval-requested"),
  approvalId: Schema.String,
  expiresAt: Schema.Number,
});

export type ToolApprovalRequestedOutput = typeof ToolApprovalRequestedOutput.Type;

export const ToolApprovalRefusal = Schema.Literal("denied", "expired", "not-repeated");

export type ToolApprovalRefusal = typeof ToolApprovalRefusal.Type;

export const ToolApprovalRefusedOutput = Schema.Struct({
  status: ToolApprovalRefusal,
  approvalId: Schema.String,
  message: Schema.String,
});

export type ToolApprovalRefusedOutput = typeof ToolApprovalRefusedOutput.Type;

export const ToolApprovalOutput = Schema.Union(
  ToolApprovalRequestedOutput,
  ToolApprovalRefusedOutput,
);

export type ToolApprovalOutput = typeof ToolApprovalOutput.Type;

export type ToolApprovalEndedBy = "member" | "timeout" | "turn_stopped";

export interface ToolApprovalTurn {
  readonly conversationId: string;
  readonly user: { readonly memberId: string; readonly orgId: string; readonly userId: string };
  readonly agentKind: ConversationType;
}

export interface ToolItemApprovalRequested {
  readonly _tag: "ApprovalRequested";
  readonly approvalId: string;
  readonly expiresAt: number;
  readonly summary: ToolApprovalSummary;
}

export interface ToolItemApprovalRefused {
  readonly _tag: "ApprovalRefused";
  readonly refusal: ToolApprovalRefusedOutput;
}

export interface ToolItemApproved {
  readonly _tag: "Approved";
  readonly approvalId: string;
}

export interface ToolItemOutput<A> {
  readonly _tag: "Output";
  readonly output: A;
}

export type ToolItemGateEvent<A> =
  | ToolItemApprovalRequested
  | ToolItemApprovalRefused
  | ToolItemApproved
  | ToolItemOutput<A>;
