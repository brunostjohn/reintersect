import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  ConnectorExecuteApproval,
  ConnectorExecuteConnection,
  ConnectorExecuteConnector,
  ConnectorExecuteInputRequest,
  ConnectorExecuteItemStatus,
  ConnectorExecuteTruncation,
  ConnectorToolkitStatus,
  ConnectorToolSource,
  TranscriptItemPreview,
  TranscriptPart,
  TranscriptSegmentKind,
} from "@reintersect/database/agentTranscript";
import type { QueryResultType } from "@reintersect/database/zero";
import type { AgentToolApprovalsResult, queries } from "@reintersect/zero";
import type { LiveAnchor } from "./liveParts";

export type AgentEvent = QueryResultType<typeof queries.ai.conversationEvents>[number];

export interface TurnChainItem {
  key: string;
  partIndex: number;
  part: TranscriptPart | TranscriptItemPreview;
  preview: TranscriptItemPreview;
  local: boolean;
}

export interface TurnSegment {
  key: string;
  id: string;
  anchor: number;
  kind: TranscriptSegmentKind;
  complete: boolean;
  part: TranscriptPart | null;
  persisted: boolean;
  itemCount: number;
  items: readonly TurnChainItem[];
}

export interface PersistedSegmentRecord {
  id: string;
  anchor: number;
  kind: string;
  complete: boolean;
  part: unknown;
  summary: unknown;
}

export interface TurnMessageRecord {
  id: string;
  schemaVersion: number;
  message: unknown;
  persistedSteps: number;
  persistedParts: number;
  transcriptSummary: unknown;
}

export interface BuildTurnSegmentsOptions {
  messageId: string;
  message: TurnMessageRecord | undefined;
  persisted: readonly PersistedSegmentRecord[];
  live: AgentUIMessage | undefined;
  anchors: readonly LiveAnchor[];
}

export type ActivityIconName =
  | "alert"
  | "ban"
  | "bookOpen"
  | "bot"
  | "check"
  | "eye"
  | "file"
  | "folderOpen"
  | "folderSearch"
  | "git"
  | "globe"
  | "listTodo"
  | "pencil"
  | "plan"
  | "pullRequest"
  | "search"
  | "skill"
  | "terminal"
  | "tools"
  | "upload";

export interface LabelSegment {
  readonly text: string;
  readonly kind: "text" | "subject" | "phrase";
}

export interface StepActivity {
  readonly icon: ActivityIconName;
  readonly label: string;
  readonly parts?: readonly LabelSegment[];
}

export type StepPhase = "running" | "settled" | "failed" | "declined" | "stopped";

export interface HarnessWebSearchSource {
  readonly url: string;
  readonly title?: string;
  readonly hostname: string;
}

export interface HarnessWebSearchStep {
  readonly kind: "webSearch";
  readonly query?: string;
  readonly sources: readonly HarnessWebSearchSource[];
}

export interface HarnessSubagentStep {
  readonly kind: "subagent";
  readonly description?: string;
  readonly prompt?: string;
  readonly result?: string;
  readonly background: boolean;
}

export interface HarnessBackgroundCommandStep {
  readonly kind: "backgroundCommand";
  readonly command: string;
  readonly description?: string;
}

export interface HarnessToolStep {
  readonly kind: "tool";
  readonly name: string;
  readonly server?: string;
  readonly input: unknown;
  readonly output: unknown;
}

export interface HarnessWebPageStep {
  readonly kind: "webPage";
  readonly url?: string;
  readonly prompt?: string;
  readonly summary?: string;
}

export interface HarnessPlanStep {
  readonly kind: "plan";
  readonly plan?: string;
}

export interface HarnessSkillStep {
  readonly kind: "skill";
  readonly skill?: string;
}

export interface HarnessMonitorStep {
  readonly kind: "monitor";
  readonly command?: string;
  readonly url?: string;
  readonly description?: string;
}

export type HarnessAgentAction = "message" | "wait" | "close" | "resume";

export interface HarnessAgentTarget {
  readonly agentId: string;
  readonly status?: string;
  readonly reply?: string;
}

export interface HarnessAgentCallStep {
  readonly kind: "agentCall";
  readonly action: HarnessAgentAction;
  readonly targets: readonly HarnessAgentTarget[];
  readonly message?: string;
  readonly undelivered: boolean;
  readonly reason?: string;
  readonly timedOut: boolean;
}

export type HarnessDetailStep =
  | HarnessWebPageStep
  | HarnessPlanStep
  | HarnessSkillStep
  | HarnessMonitorStep;

export type HarnessStep =
  | HarnessWebSearchStep
  | HarnessSubagentStep
  | HarnessBackgroundCommandStep
  | HarnessToolStep
  | HarnessDetailStep
  | HarnessAgentCallStep;

export interface HarnessStepPart {
  readonly type: "harness-step";
  readonly toolCallId: string;
  readonly toolName: string;
  readonly state: string;
  readonly step: HarnessStep;
  readonly errorText?: string;
  readonly stopped?: boolean;
}

export interface HarnessToolSource {
  readonly type: string;
  readonly toolCallId: string;
  readonly toolName?: string;
  readonly state: string;
  readonly input?: unknown;
  readonly rawInput?: unknown;
  readonly output?: unknown;
  readonly errorText?: string;
  readonly providerExecuted?: boolean;
  readonly hasDetail?: boolean;
}

export interface CodingLabelSource {
  readonly type: string;
  readonly state: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly stopped?: boolean;
}

export interface CodingPart extends CodingLabelSource {
  readonly toolCallId: string;
  readonly errorText?: string;
}

export type HarnessView =
  | { readonly kind: "step"; readonly part: HarnessStepPart }
  | { readonly kind: "coding"; readonly part: CodingPart }
  | { readonly kind: "hidden" };

export interface ConnectorPartLike {
  readonly state: string;
  readonly preliminary?: boolean;
  readonly errorText?: string;
  readonly input?: unknown;
  readonly output?: unknown;
}

export interface ConnectorItemApproval extends Omit<ConnectorExecuteApproval, "expiresAt"> {
  readonly expiresAt: number;
}

export interface ConnectorItem {
  readonly index: number;
  readonly status: ConnectorExecuteItemStatus;
  readonly source?: ConnectorToolSource;
  readonly toolSlug?: string;
  readonly toolkit?: string;
  readonly toolkitName?: string;
  readonly toolName?: string;
  readonly query?: string;
  readonly connector?: ConnectorExecuteConnector;
  readonly error?: string;
  readonly itemCount?: number;
  readonly preview?: string;
  readonly result?: unknown;
  readonly approval?: ConnectorItemApproval;
  readonly input?: ConnectorExecuteInputRequest;
  readonly connection?: ConnectorExecuteConnection;
  readonly truncated?: ConnectorExecuteTruncation;
}

export interface ConnectorProvider {
  readonly name: string;
  readonly toolkitSlug?: string;
  readonly toolName?: string;
  readonly iconUrl?: string;
  readonly webSearch: boolean;
}

export type ConnectorActivityIcon =
  | "provider"
  | "approval"
  | "input"
  | "alert"
  | "ban"
  | "clock"
  | "search"
  | "read";

export interface ConnectorItemActivity {
  readonly icon: ConnectorActivityIcon;
  readonly label: string;
  readonly parts?: readonly LabelSegment[];
  readonly failed: boolean;
}

export interface JsonSchemaScope {
  readonly defs: Readonly<Record<string, unknown>>;
}

export interface McpInputFieldBase {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly required: boolean;
}

export interface McpInputTextField extends McpInputFieldBase {
  readonly kind: "text";
  readonly multiline: boolean;
  readonly initial: string;
}

export interface McpInputNumberField extends McpInputFieldBase {
  readonly kind: "number";
  readonly integer: boolean;
  readonly initial: string;
}

export interface McpInputBooleanField extends McpInputFieldBase {
  readonly kind: "boolean";
  readonly initial: boolean;
}

export type McpInputChoiceValue = string | number | boolean;

export interface McpInputChoice {
  readonly id: string;
  readonly label: string;
  readonly value: McpInputChoiceValue;
}

export interface McpInputChoiceField extends McpInputFieldBase {
  readonly kind: "choice";
  readonly choices: readonly McpInputChoice[];
  readonly initial: string | undefined;
}

export type McpInputField =
  | McpInputTextField
  | McpInputNumberField
  | McpInputBooleanField
  | McpInputChoiceField;

export interface McpInputSection {
  readonly key: string;
  readonly message?: string;
  readonly fields: readonly McpInputField[];
}

export type McpInputFieldValues = Readonly<Record<string, string | boolean>>;

export type McpInputValues = Readonly<Record<string, McpInputFieldValues>>;

export type McpInputAnswers = Readonly<
  Record<string, Readonly<Record<string, McpInputChoiceValue>>>
>;

export type McpInputIssues = Readonly<Record<string, Readonly<Record<string, string>>>>;

export type McpInputStatus = "pending" | "sent" | "skipped" | "expired";

export type ToolApprovalStatus = "pending" | "approved" | "denied" | "expired";

export type ToolApprovalDecision = "approve" | "deny";

export type ToolApprovalRow = Pick<
  AgentToolApprovalsResult[number],
  "id" | "memberId" | "status" | "expiresAt"
>;

export type ToolSearchAuthType = NonNullable<ConnectorToolkitStatus["auth_type"]>;

export interface ToolSearchQueryView {
  readonly index: number;
  readonly useCase: string;
  readonly toolkits: readonly string[];
}

export interface ToolSearchTarget {
  readonly kind: "suggestion" | "unhealthy";
  readonly toolkit: string;
  readonly source: ConnectorToolSource;
  readonly name: string | undefined;
  readonly authType: ToolSearchAuthType | undefined;
}

export interface ToolSearchView {
  readonly queries: readonly ToolSearchQueryView[];
  readonly targets: readonly ToolSearchTarget[];
}

export interface McpConnectTarget {
  readonly connectorId: string;
  readonly requiredScope?: string;
  readonly turn?: { readonly conversationId: string; readonly toolCallId: string };
}
