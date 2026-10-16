import type { DiscoverResult } from "@modelcontextprotocol/client";
import type { Duration, Option } from "effect";
import type { McpSnapshotTool, McpToolApproval, McpToolReconsentReason } from "./schemas";

export type McpConnectorEra = "Modern" | "Legacy";

export type McpConnectorState = "Active" | "AwaitingReconsent" | "Disabled";

export type McpConnectorRegistration = "Static" | "Cimd" | "Dcr" | "ReintersectAuth";

export type McpNegotiation = "cached" | "fresh";

export interface McpClientConnector {
  readonly id: string;
  readonly organizationId: string;
  readonly appId: string | null;
  readonly slug: string;
  readonly name: string;
  readonly url: string;
  readonly era: McpConnectorEra;
  readonly discoverResult: Option.Option<DiscoverResult>;
  readonly status: McpConnectorState;
  readonly registrationMode: McpConnectorRegistration;
  readonly allowlist: ReadonlyArray<string>;
  readonly tools: ReadonlyArray<McpSnapshotTool>;
  readonly toolSnapshotAt: Option.Option<Date>;
  readonly updatedAt: Date;
}

export interface McpClientTarget {
  readonly connectorId: string;
  readonly memberId: string;
}

export interface McpSessionOptions {
  readonly negotiation?: McpNegotiation;
  readonly agentConversationId?: string;
}

export interface McpCallToolOptions extends McpClientTarget {
  readonly tool: McpSnapshotTool;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly inputResponses?: Readonly<Record<string, unknown>>;
  readonly requestState?: string;
  readonly timeout?: Duration.Duration;
}

export interface McpListedTools {
  readonly tools: ReadonlyArray<unknown>;
  readonly ttlMs: Option.Option<number>;
  readonly era: McpConnectorEra;
  readonly eraProvisional: boolean;
  readonly discoverResult: Option.Option<DiscoverResult>;
}

export interface McpToolPolicy {
  readonly tool: McpSnapshotTool;
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
  readonly openWorld: boolean;
  readonly allowed: boolean;
  readonly approval: McpToolApproval;
  readonly reconsent: ReadonlyArray<McpToolReconsentReason>;
  readonly requiresApproval: boolean;
}

export interface McpToolKeyOptions {
  readonly connectorSlug: string;
  readonly toolName: string;
}

export interface RefreshMcpToolSnapshotOptions {
  readonly connectorId: string;
  readonly memberId: Option.Option<string>;
}
