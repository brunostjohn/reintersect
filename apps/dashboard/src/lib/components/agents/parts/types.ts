import type { Chat } from "@ai-sdk/svelte";
import type {
  AgentDataParts,
  AgentUIMessage,
  AllTools,
  WebSearchSource,
} from "@reintersect/background-jobs/ai";
import type { ToolApprovalSummary } from "@reintersect/background-jobs/ai/approvals";
import type { ClientToolName, ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import type {
  ConnectorExecuteApproval,
  ConnectorExecuteConnection,
  ConnectorExecuteConnector,
  ConnectorExecuteInputRequest,
  ConnectorExecuteItemStatus,
  ConnectorExecuteTruncation,
  ConnectorToolkitStatus,
  ConnectorToolSource,
  ConnectSuggestion,
} from "@reintersect/database/agentTranscript";
import type { DeepPartial, UIMessagePart } from "ai";
import type { HarnessNormalizedPart } from "$lib/components/agents/harness/types";
import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
import type { CodingToolName } from "./codingActivity";

type PartialPayload<Part> = {
  [Key in keyof Part]: Key extends "input" | "output" | "data"
    ? DeepPartial<Part[Key]> | undefined
    : Part[Key];
};

export type AllParts = PartialPayload<UIMessagePart<AgentDataParts, AllTools>>;
export type AllPartNames = AllParts["type"];
export type PartByType<T extends AllPartNames> = Extract<AllParts, { type: T }>;

export type ChainPartName =
  | "reasoning"
  | "tool-multiChoice"
  | "tool-createConnection"
  | "tool-SetTodos"
  | "tool-AddTodo"
  | "tool-MarkTodoDone"
  | "tool-UpdateTodoStatus"
  | "tool-TodoWrite"
  | "tool-SearchConnectorTools"
  | "tool-ExecuteConnectorTools"
  | "tool-ConnectorWorkbench"
  | "tool-ViewAsset"
  | "tool-FindInAsset"
  | "tool-RenderAssetPage"
  | "tool-WaitForVideo"
  | "tool-ViewLink"
  | "tool-FindInLink"
  | "tool-LookupEmoji"
  | "tool-ListEmojis";

export type ChainPart = Extract<AllParts, { type: ChainPartName | `tool-${CodingToolName}` }>;

export interface IndexedChainPart {
  part: ChainPart;
  partIndex: number;
}

export type ViewPart = AllParts | HarnessNormalizedPart;

export type ViewChainPart = ChainPart | HarnessNormalizedPart;

export interface IndexedViewChainPart {
  part: ViewChainPart;
  partIndex: number;
}

export type ChainPartProps<T extends ChainPartName> = {
  part: PartByType<T>;
  isLast: boolean;
  shimmer: boolean;
};

export type PartProps<T extends AllPartNames> = {
  part: PartByType<T>;
  partIndex: number;
  chat: Chat<AgentUIMessage>;
  isLastMessage: boolean;
  renderedFrom: "chat" | "zero";
  messages: AgentUIMessage[];
};

export interface StoredConnectorCallView {
  readonly index: number;
  readonly toolSlug: string | undefined;
  readonly successful: boolean;
  readonly error: string | undefined;
  readonly itemCount: number | undefined;
  readonly preview: string | undefined;
  readonly sources: ReadonlyArray<WebSearchSource>;
}

export interface StoredConnectorOutputView {
  readonly kind: "connector";
  readonly error: string | undefined;
  readonly calls: ReadonlyArray<StoredConnectorCallView>;
}

export interface StoredPreviewOutputView {
  readonly kind: "preview";
  readonly preview: string;
}

export type StoredToolOutputView = StoredConnectorOutputView | StoredPreviewOutputView;

export interface MultiExecuteScope {
  readonly indices: ReadonlySet<number> | undefined;
  readonly whole: boolean;
}

export interface ConnectorItemApproval extends Pick<ConnectorExecuteApproval, "approvalId"> {
  readonly summary: ToolApprovalSummary;
  readonly expiresAt: number | undefined;
}

export interface ConnectorItemView {
  readonly index: number;
  readonly toolSlug: string;
  readonly source: ConnectorToolSource;
  readonly toolkit: string | undefined;
  readonly toolkitName: string | undefined;
  readonly connector: ConnectorExecuteConnector | undefined;
  readonly status: ConnectorExecuteItemStatus;
  readonly error: string | undefined;
  readonly approval: ConnectorItemApproval | undefined;
  readonly input: ConnectorExecuteInputRequest | undefined;
  readonly connection: ConnectorExecuteConnection | undefined;
  readonly truncated: ConnectorExecuteTruncation | undefined;
}

export interface ExecutePartSource {
  readonly state: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly preliminary?: boolean;
}

export type ToolSearchAuthType = NonNullable<ConnectorToolkitStatus["auth_type"]>;

export interface ToolSearchQueryView {
  readonly index: number;
  readonly useCase: string;
  readonly toolkits: ReadonlyArray<string>;
}

export type ToolSearchSuggestionView = Pick<ConnectSuggestion, "toolkit" | "source" | "name">;

export interface ToolSearchUnhealthyView
  extends Pick<ConnectorToolkitStatus, "toolkit" | "source"> {
  readonly authType: ToolSearchAuthType | undefined;
}

export interface ToolSearchView {
  readonly queries: ReadonlyArray<ToolSearchQueryView>;
  readonly suggestions: ReadonlyArray<ToolSearchSuggestionView>;
  readonly unhealthy: ReadonlyArray<ToolSearchUnhealthyView>;
}

export interface ToolkitTarget {
  readonly kind: "suggestion" | "unhealthy";
  readonly toolkit: string;
  readonly name: string;
  readonly authType: ToolSearchAuthType | undefined;
  readonly connector: IntegrationInstalledConnector | undefined;
}

export type ClientToolProps<T extends ClientToolName> = {
  input: ClientTools[T]["input"];
  submit: (output: ClientTools[T]["output"]) => Promise<void>;
  skip: (output: ClientTools[T]["output"]) => Promise<void>;
  chatId: string;
  messageId: string;
  toolCallId: string;
  startedByMe: boolean;
};
