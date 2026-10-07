import type { HARNESS_V1_BUILTIN_TOOLS } from "@ai-sdk/harness";
import type { createClaudeCode } from "@ai-sdk/harness-claude-code";
import type { createCodex } from "@ai-sdk/harness-codex";
import type { Tool, Toolkit } from "@effect/ai";
import type { ModelProvider } from "@reintersect/database";
import type { ConnectorToolNames, ConnectorToolSlug } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { FlexibleSchema, InferSchema, InferUITools, ToolUIPart, UIMessage } from "ai";
import type { clientTools } from "#ai/clientTools/index";
import type { MultiExecuteAuth, ToolkitAuthType } from "#ai/schema";
import type {
  AgentOnlyReintersectToolkit,
  ExecuteToolkit,
  PrivateConversationToolkit,
  ReintersectToolkit,
} from "#ai/tools/reintersectToolkit";
import type { StreamCursorData } from "#ai/transcript/index";

/** JSON object returned by Composio when a nested payload has no stable schema. */
export type ComposioJsonObject = Record<string, unknown>;

/** Common runtime envelope returned by Composio tool execution. */
export interface ComposioToolOutput<Data = ComposioJsonObject> {
  data: Data;
  error: string | null;
  successful: boolean;
  logId?: string;
  sessionInfo?: unknown;
}

export interface ComposioSearchToolsQuery {
  use_case: string;
  known_fields?: string;
}

export interface ComposioSearchToolsInput {
  queries: ComposioSearchToolsQuery[];
  session?: {
    id?: string;
    generate_id?: boolean;
  };
  model?: string;
}

export interface ComposioSearchToolsReferenceSnippet {
  description: string;
  code: string;
}

export interface ComposioSearchToolsResult {
  index: number;
  use_case: string;
  primary_tool_slugs: string[];
  related_tool_slugs: string[];
  toolkits: string[];
  reasoning: string;
  task_difficulty: string;
  recommended_plan_steps?: string[];
  known_pitfalls?: string[];
  reference_workbench_snippets?: ComposioSearchToolsReferenceSnippet[];
  error?: string | null;
}

/** Search output intentionally keeps schema bodies opaque because Composio may change them. */
export interface ComposioSearchToolSchema {
  tool_slug?: string;
  toolkit?: string;
  description?: string | null;
  input_schema?: ComposioJsonObject | null;
  usage_guidelines?: string | null;
}

export type ComposioConnectionAccountType = "PRIVATE" | "SHARED";

export interface ComposioToolkitConnectionStatus {
  toolkit: string;
  description: string;
  has_active_connection: boolean;
  connection_details: ComposioJsonObject;
  status_message: string;
  current_user_info?: ComposioJsonObject | null;
  account_type?: ComposioConnectionAccountType | null;
  /** Injected by the dual-session wrapper: which credential scope(s) this toolkit is connected with. */
  auth_type?: ToolkitAuthType;
}

export interface ComposioSearchToolsTimeInfo {
  current_time_utc: string;
  current_time_utc_epoch_seconds: number;
  message: string;
}

export interface ComposioSearchToolsSession {
  id: string;
  generate_id: boolean;
  instructions: string;
}

export interface ComposioSearchToolsData {
  results: ComposioSearchToolsResult[];
  tool_schemas: Record<string, ComposioSearchToolSchema>;
  toolkit_connection_statuses: ComposioToolkitConnectionStatus[];
  time_info: ComposioSearchToolsTimeInfo;
  session: ComposioSearchToolsSession;
  next_steps_guidance: string[];
}

export type ComposioSearchToolsOutput = ComposioToolOutput<ComposioSearchToolsData>;

export type ComposioToolSchemaPart = "input_schema" | "output_schema";

export interface ComposioGetToolSchemasInput {
  tool_slugs: string[];
  include?: ComposioToolSchemaPart[];
  session_id?: string;
}

export interface ComposioToolSchema {
  toolkit: string;
  tool_slug: string;
  description?: string | null;
  input_schema?: ComposioJsonObject;
  output_schema?: ComposioJsonObject;
}

export interface ComposioGetToolSchemasData {
  success: boolean;
  tool_schemas: Record<string, ComposioToolSchema>;
  not_found?: string[];
  suggestions?: Record<string, string[]>;
  not_found_message?: string;
}

export type ComposioGetToolSchemasOutput = ComposioToolOutput<ComposioGetToolSchemasData>;

export interface ComposioManageConnectionsInput {
  toolkits: string[];
  reinitiate_all?: boolean;
  session_id?: string;
}

export type ComposioManagedConnectionStatus = "active" | "initiated" | "failed";

export interface ComposioManagedConnection {
  toolkit: string;
  status: ComposioManagedConnectionStatus;
  has_active_connection?: boolean;
  auth_config_id?: string | null;
  connected_account_id?: string | null;
  created_at?: string | null;
  current_user_info?: ComposioJsonObject | null;
  error_message?: string | null;
  instruction?: string | null;
  redirect_url?: string | null;
  was_reinitiated?: boolean | null;
  account_type?: ComposioConnectionAccountType | null;
}

export interface ComposioManageConnectionsSummary {
  total_toolkits?: number;
  active_connections?: number;
  initiated_connections?: number;
  failed_connections?: number;
}

export interface ComposioManageConnectionsSession {
  id: string;
  instructions: string;
}

export interface ComposioManageConnectionsData {
  message: string;
  results: Record<string, ComposioManagedConnection>;
  summary?: ComposioManageConnectionsSummary;
  session?: ComposioManageConnectionsSession;
}

export type ComposioManageConnectionsOutput = ComposioToolOutput<ComposioManageConnectionsData>;

export interface ComposioWaitForConnectionsInput {
  toolkits: string[];
  mode?: "any" | "all";
  session_id?: string;
}

/** Wait results are intentionally optional because this conditional tool has schema drift. */
export interface ComposioWaitConnection {
  toolkit?: string;
  status?: string;
  has_active_connection?: boolean;
  connected_account_id?: string;
  auth_config_id?: string;
  created_at?: string;
  current_user_info?: ComposioJsonObject | null;
  error_message?: string;
}

export interface ComposioWaitForConnectionsSession {
  id?: string;
  instructions?: string;
}

export interface ComposioWaitForConnectionsData {
  message: string;
  results: Record<string, ComposioWaitConnection>;
  session?: ComposioWaitForConnectionsSession;
}

export type ComposioWaitForConnectionsOutput = ComposioToolOutput<ComposioWaitForConnectionsData>;

export interface ComposioMultiExecuteToolCall {
  tool_slug: string;
  arguments: ComposioJsonObject;
  /** Present in Composio's execution API, but omitted from some generated schema snapshots. */
  account?: string;
  /** Injected by the dual-session wrapper: which credential scope runs this tool. */
  auth?: MultiExecuteAuth;
}

export interface ComposioMultiExecuteToolInput {
  tools: ComposioMultiExecuteToolCall[];
  sync_response_to_workbench: boolean;
  thought?: string;
  current_step?: string;
  current_step_metric?: string;
  session_id?: string;
}

export interface ComposioMultiExecuteToolResult {
  tool_slug: string;
  index: number;
  error?: string | null;
  response?: ComposioJsonObject | null;
}

export interface ComposioMultiExecuteToolSession {
  id?: string;
  instructions?: string;
}

export interface ComposioMultiExecuteToolData {
  results: ComposioMultiExecuteToolResult[];
  total_count: number;
  success_count: number;
  error_count: number;
  session?: ComposioMultiExecuteToolSession | null;
  remote_file_info?: ComposioJsonObject | null;
  next_steps?: string | null;
}

export type ComposioMultiExecuteToolOutput = ComposioToolOutput<ComposioMultiExecuteToolData>;

export interface ComposioRemoteBashToolInput {
  command: string;
  session_id?: string;
}

export interface ComposioRemoteBashToolSession {
  id: string;
  instructions: string;
}

export interface ComposioRemoteBashToolData {
  stdout: string;
  stdoutLines: number;
  stderr: string;
  stderrLines: number;
  session?: ComposioRemoteBashToolSession;
  stdout_file_path?: string;
  stderr_file_path?: string;
  sandbox_id_suffix?: string;
}

export type ComposioRemoteBashToolOutput = ComposioToolOutput<ComposioRemoteBashToolData>;

export interface ComposioRemoteWorkbenchInput {
  code_to_execute: string;
  thought?: string;
  current_step?: string;
  current_step_metric?: string;
  session_id?: string;
}

export interface ComposioRemoteWorkbenchSession {
  id: string;
  instructions: string;
}

export interface ComposioRemoteWorkbenchData {
  results: string;
  stdout: string;
  stderr: string;
  error?: string;
  session?: ComposioRemoteWorkbenchSession;
  results_file_path?: string;
  stdout_file_path?: string;
  stderr_file_path?: string;
  sandbox_id_suffix?: string;
}

export type ComposioRemoteWorkbenchOutput = ComposioToolOutput<ComposioRemoteWorkbenchData>;

interface ConnectorMetaToolIO {
  COMPOSIO_SEARCH_TOOLS: {
    input: ComposioSearchToolsInput;
    output: ComposioSearchToolsOutput;
  };
  COMPOSIO_GET_TOOL_SCHEMAS: {
    input: ComposioGetToolSchemasInput;
    output: ComposioGetToolSchemasOutput;
  };
  COMPOSIO_MANAGE_CONNECTIONS: {
    input: ComposioManageConnectionsInput;
    output: ComposioManageConnectionsOutput;
  };
  COMPOSIO_WAIT_FOR_CONNECTIONS: {
    input: ComposioWaitForConnectionsInput;
    output: ComposioWaitForConnectionsOutput;
  };
  COMPOSIO_MULTI_EXECUTE_TOOL: {
    input: ComposioMultiExecuteToolInput;
    output: ComposioMultiExecuteToolOutput;
  };
  COMPOSIO_REMOTE_BASH_TOOL: {
    input: ComposioRemoteBashToolInput;
    output: ComposioRemoteBashToolOutput;
  };
  COMPOSIO_REMOTE_WORKBENCH: {
    input: ComposioRemoteWorkbenchInput;
    output: ComposioRemoteWorkbenchOutput;
  };
}

/** Literal UI-tool map used by AI SDK to discriminate the connector meta-tool message parts. */
export type ConnectorMetaUITools = {
  [Slug in ConnectorToolSlug as ConnectorToolNames[Slug]]: ConnectorMetaToolIO[Slug];
};

export type ConnectorMetaToolName = keyof ConnectorMetaUITools;

type ReintersectToolkitTools = Toolkit.Tools<typeof ReintersectToolkit>;
export type ReintersectToolName = keyof ReintersectToolkitTools;
export type ReintersectUITools = {
  [K in ReintersectToolName]: {
    input: Tool.Parameters<ReintersectToolkitTools[K]>;
    output: Tool.SuccessEncoded<ReintersectToolkitTools[K]>;
  };
};

type AgentOnlyReintersectToolkitTools = Toolkit.Tools<typeof AgentOnlyReintersectToolkit>;
export type AgentOnlyReintersectToolName = keyof AgentOnlyReintersectToolkitTools;
export type AgentOnlyReintersectUITools = {
  [K in AgentOnlyReintersectToolName]: {
    input: Tool.Parameters<AgentOnlyReintersectToolkitTools[K]>;
    output: Tool.SuccessEncoded<AgentOnlyReintersectToolkitTools[K]>;
  };
};

type PrivateConversationToolkitTools = Toolkit.Tools<typeof PrivateConversationToolkit>;
export type PrivateConversationToolName = keyof PrivateConversationToolkitTools;
export type PrivateConversationUITools = {
  [K in PrivateConversationToolName]: {
    input: Tool.Parameters<PrivateConversationToolkitTools[K]>;
    output: Tool.SuccessEncoded<PrivateConversationToolkitTools[K]>;
  };
};

type ExecuteToolkitTools = Toolkit.Tools<typeof ExecuteToolkit>;
export type ExecuteToolName = keyof ExecuteToolkitTools;
export type ExecuteUITools = {
  [K in ExecuteToolName]: {
    input: Tool.Parameters<ExecuteToolkitTools[K]>;
    output: Tool.SuccessEncoded<ExecuteToolkitTools[K]>;
  };
};

/** Shared harness builtin tools common to every `@ai-sdk/harness` adapter. */
export type HarnessSharedTools = InferUITools<typeof HARNESS_V1_BUILTIN_TOOLS>;

/** Claude Code CLI builtin tools (Read, Write, Edit, Bash, Glob, Grep, …). */
export type ClaudeCodeHarnessTools = InferUITools<
  ReturnType<typeof createClaudeCode>["builtinTools"]
>;

/** Codex CLI builtin tools (shell/bash, web search). */
export type CodexHarnessTools = InferUITools<ReturnType<typeof createCodex>["builtinTools"]>;

/** All harness UI tool maps: shared builtins plus each adapter's specifics. */
export type HarnessTools = HarnessSharedTools & ClaudeCodeHarnessTools & CodexHarnessTools;

export type AllTools = ConnectorMetaUITools &
  ReintersectUITools &
  AgentOnlyReintersectUITools &
  PrivateConversationUITools &
  ExecuteUITools &
  HarnessTools &
  InferUITools<typeof clientTools>;

export type AllToolNames = keyof AllTools;

export type AllToolParts = ToolUIPart<AllTools>;

export interface AgentStepTiming {
  startedAt: number;
  finishedAt: number;
}

export interface AgentToolTiming {
  startedAt: number;
  finishedAt?: number;
}

export interface AgentMessageTiming {
  startedAt: number;
  finishedAt?: number;
  steps: AgentStepTiming[];
  tools?: Record<string, AgentToolTiming>;
}

export interface AgentMessageUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface Metadata {
  timing?: AgentMessageTiming;
  traceId?: string;
  usage?: AgentMessageUsage;
}

export type AgentErrorKind =
  | "provider-overloaded"
  | "provider-rate-limit"
  | "provider-usage-limit"
  | "provider-credentials"
  | "provider-billing"
  | "provider-rejected"
  | "provider-declined"
  | "provider-unavailable"
  | "session-start"
  | "session-unrecoverable"
  | "stream-failed"
  | "publish-failed"
  | "account-switched"
  | "draft-published"
  | "internal";

export type AgentErrorPhase = "retrying" | "recovered" | "failed";

export interface AgentErrorData {
  kind: AgentErrorKind;
  phase: AgentErrorPhase;
  provider: ModelProvider | null;
  title: string;
  detail?: string;
  resetsAt?: number;
  attempt?: number;
  maxAttempts?: number;
  nextAttemptAt?: number;
  failedStreamId?: string;
  retryable: boolean;
}

export type AgentDataParts = {
  agentError: AgentErrorData;
  userContent: JSONContent;
  streamCursor: StreamCursorData;
};

export type AgentUIMessage = UIMessage<Metadata, AgentDataParts, AllTools>;

export type AgentErrorPart = Extract<AgentUIMessage["parts"][number], { type: "data-agentError" }>;

export type UserContentPart = Extract<
  AgentUIMessage["parts"][number],
  { type: "data-userContent" }
>;

export const AGENT_ERROR_PART_ID = "agent-error";

export const isAgentErrorPart = (part: AgentUIMessage["parts"][number]): part is AgentErrorPart =>
  part.type === "data-agentError";

export const isUserContentPart = (part: AgentUIMessage["parts"][number]): part is UserContentPart =>
  part.type === "data-userContent";

export const getUserContent = (message: AgentUIMessage) =>
  message.parts.find(isUserContentPart)?.data;

export { settleMessageTiming } from "#ai/settleMessageTiming";
export { settleStreamingParts } from "#ai/settleStreamingParts";
export { traceIdOf, withTraceId } from "#ai/traceMetadata";

export type ConnectorMetaToolPart = Extract<
  AgentUIMessage["parts"][number],
  { type: `tool-${ConnectorMetaToolName}` }
>;

export type DeepPartial<T> = T extends FlexibleSchema
  ? DeepPartialInternal<InferSchema<T>>
  : DeepPartialInternal<T>;
export type DeepPartialInternal<T> = T extends
  | null
  | undefined
  | string
  | number
  | boolean
  | symbol
  | bigint
  | void
  | Date
  | RegExp
  | ((...arguments_: any[]) => unknown)
  | (new (
      ...arguments_: any[]
    ) => unknown)
  ? T
  : T extends Map<infer KeyType, infer ValueType>
    ? PartialMap<KeyType, ValueType>
    : T extends Set<infer ItemType>
      ? PartialSet<ItemType>
      : T extends ReadonlyMap<infer KeyType, infer ValueType>
        ? PartialReadonlyMap<KeyType, ValueType>
        : T extends ReadonlySet<infer ItemType>
          ? PartialReadonlySet<ItemType>
          : T extends object
            ? T extends ReadonlyArray<infer ItemType>
              ? ItemType[] extends T
                ? readonly ItemType[] extends T
                  ? ReadonlyArray<DeepPartialInternal<ItemType | undefined>>
                  : Array<DeepPartialInternal<ItemType | undefined>>
                : PartialObject<T>
              : PartialObject<T>
            : unknown;
export type PartialMap<KeyType, ValueType> = {} & Map<
  DeepPartialInternal<KeyType>,
  DeepPartialInternal<ValueType>
>;
export type PartialSet<T> = {} & Set<DeepPartialInternal<T>>;
export type PartialReadonlyMap<KeyType, ValueType> = {} & ReadonlyMap<
  DeepPartialInternal<KeyType>,
  DeepPartialInternal<ValueType>
>;
export type PartialReadonlySet<T> = {} & ReadonlySet<DeepPartialInternal<T>>;
export type PartialObject<ObjectType extends object> = {
  [KeyType in keyof ObjectType]?: DeepPartialInternal<ObjectType[KeyType]>;
};

export {
  AGENT_CITED_URL_LIMIT,
  type AgentCitedUrl,
  type AgentCitedUrlForm,
  agentCitedUrls,
  WEB_SEARCH_SOURCE_LIMIT,
  WebSearchArgumentsSchema,
  type WebSearchCallSources,
  WebSearchResponseSchema,
  type WebSearchSource,
  webSearchCallSources,
  webSearchSourcesOf,
} from "./webSearch.ts";
