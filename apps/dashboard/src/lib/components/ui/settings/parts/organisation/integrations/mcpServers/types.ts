import type { MyMcpConnectionsResult, WorkspaceMcpConnectorsResult } from "@reintersect/zero";
import type { Effect } from "effect";
import type { McpConnectorsRPCClient } from "$lib/effect";

type McpConnectorsClient = Effect.Effect.Success<typeof McpConnectorsRPCClient>;

export type WorkspaceMcpConnector = WorkspaceMcpConnectorsResult[number];

export type MyMcpConnection = MyMcpConnectionsResult[number];

export type McpToolApproval = "default" | "always" | "never";

export type McpToolKind = "read" | "write" | "destructive";

export type McpToolAsk = "ask" | "auto";

export type McpToolReconsentReason = "new" | "write" | "destructive";

export type McpToolsNotice = "changed" | "destructive";

export type McpConnectionState = "none" | "connected" | "expired";

export interface McpToolView {
  readonly name: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly kind: McpToolKind;
  readonly allowed: boolean;
  readonly approval: McpToolApproval;
  readonly ask: McpToolAsk;
  readonly approvalFor: Readonly<Record<McpToolAsk, McpToolApproval>>;
  readonly choice: "open" | "fixed";
  readonly reconsent: ReadonlyArray<McpToolReconsentReason>;
}

export type AddMcpServerPayload = Parameters<McpConnectorsClient["AddMcpConnector"]>[0];

export type AddMcpServerResult = Effect.Effect.Success<
  ReturnType<McpConnectorsClient["AddMcpConnector"]>
>;

export type AddMcpServerFailure = Effect.Effect.Error<
  ReturnType<McpConnectorsClient["AddMcpConnector"]>
>;

export type UpdateMcpToolsPayload = Parameters<McpConnectorsClient["UpdateMcpConnectorTools"]>[0];

export type UpdateMcpToolsFailure = Effect.Effect.Error<
  ReturnType<McpConnectorsClient["UpdateMcpConnectorTools"]>
>;

export type McpToolsDraftPayload = Omit<UpdateMcpToolsPayload, "connectorId" | "snapshotAt">;

export type AddMcpServerProblem =
  | { readonly _tag: "duplicate"; readonly connectorId: string; readonly line: string }
  | { readonly _tag: "needsClient"; readonly line: string }
  | { readonly _tag: "other"; readonly line: string };
