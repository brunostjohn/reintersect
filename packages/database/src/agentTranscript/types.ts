import type { UIDataTypes, UIMessagePart, UITools } from "ai";
import type { Option } from "effect";
import type { ConnectorExecuteItemFields } from "#agentTranscript/executeEnvelope";

export type TranscriptPart = UIMessagePart<UIDataTypes, UITools>;

export type TranscriptCloserKind = "text" | "error" | "update" | "outcome";

export type TranscriptSegmentKind = "chain" | TranscriptCloserKind;

interface TranscriptSegmentFields {
  anchor: number;
  complete: boolean;
  firstStepIndex: number;
  lastStepIndex: number;
}

export interface TranscriptChainSegment extends TranscriptSegmentFields {
  kind: "chain";
  startedAt?: number;
}

export interface TranscriptCloserSegment extends TranscriptSegmentFields {
  kind: TranscriptCloserKind;
  part: TranscriptPart;
}

export type TranscriptSegment = TranscriptChainSegment | TranscriptCloserSegment;

export interface TranscriptItem {
  partIndex: number;
  stepIndex: number;
  segmentAnchor: number;
  hidden: boolean;
  part: TranscriptPart;
  displayPart?: TranscriptPart;
}

export interface FoldBoundary {
  partCount: number;
  stepCount: number;
  spanAnchor: number;
  openChain: TranscriptChainSegment | null;
  fileChangeFingerprints: string[];
}

export interface TranscriptStepFold {
  segments: TranscriptSegment[];
  items: TranscriptItem[];
  boundary: FoldBoundary;
}

export interface TranscriptFold extends TranscriptStepFold {
  stepCount: number;
  partCount: number;
}

export interface TranscriptStepTiming {
  startedAt: number;
  finishedAt?: number;
}

export interface TranscriptTiming {
  startedAt: number;
  finishedAt?: number;
  steps: ReadonlyArray<TranscriptStepTiming>;
}

export type TranscriptToolState =
  | "input-streaming"
  | "input-available"
  | "approval-requested"
  | "approval-responded"
  | "output-available"
  | "output-error"
  | "output-denied";

export type TranscriptPreviewFields = Readonly<Record<string, unknown>>;

export interface TranscriptHiddenItemPreview {
  type: string;
  hidden: true;
  hasDetail: true;
}

export interface TranscriptReasoningItemPreview {
  type: "reasoning";
  text: string;
  state?: "streaming" | "done";
  startedAt?: number;
  finishedAt?: number;
  headed: boolean;
  empty: boolean;
  hasDetail: boolean;
}

export interface TranscriptToolApproval {
  id: string;
  approved?: boolean;
  reason?: string;
}

export interface TranscriptToolItemPreview {
  type: `tool-${string}` | "dynamic-tool";
  toolName?: string;
  toolCallId: string;
  state: TranscriptToolState;
  preliminary?: boolean;
  providerExecuted?: boolean;
  errorText?: string;
  startedAt?: number;
  finishedAt?: number;
  approval?: TranscriptToolApproval;
  input?: TranscriptPreviewFields;
  output?: TranscriptPreviewFields;
  hasDetail: boolean;
}

export type TranscriptItemPreview =
  | TranscriptHiddenItemPreview
  | TranscriptReasoningItemPreview
  | TranscriptToolItemPreview;

export interface TranscriptToolPayloadSource {
  state: TranscriptToolState;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

export type TranscriptToolPayload = Pick<
  TranscriptToolItemPreview,
  "input" | "output" | "errorText"
>;

export type TranscriptPreviewDecoder = (value: unknown) => Option.Option<TranscriptPreviewFields>;

export interface TranscriptToolCallCount {
  slug: string;
  count: number;
}

export interface TranscriptFacts {
  toolCalls: TranscriptToolCallCount[];
  connectedSlugs: string[];
  questionCount: number;
  subagentCount?: number;
  webSearchCount?: number;
}

export interface TranscriptChainSummary extends TranscriptFacts {
  complete: boolean;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
  firstStepIndex: number;
  lastStepIndex: number;
  chainOrdinal: number;
  itemCount: number;
}

export interface TranscriptWebSearchSource {
  hostname: string;
  url: string;
  title?: string;
  publishedDate?: string;
}

export interface TranscriptPendingClientTool {
  toolCallId: string;
  type: "tool-multiChoice" | "tool-createConnection";
  input: unknown;
}

export interface TranscriptOutcome {
  anchor: number;
  kind: "complete" | "failed";
  sentence: string;
}

export interface TranscriptProgress {
  anchor: number;
  update: string;
}

export interface TranscriptLatestActivity {
  partIndex: number;
  preview: TranscriptReasoningItemPreview | TranscriptToolItemPreview;
}

export interface PersistedSegmentSummary extends TranscriptSegmentFields {
  kind: TranscriptSegmentKind;
  summary: Pick<TranscriptChainSummary, "startedAt" | "chainOrdinal"> | null;
}

export interface TranscriptSummary {
  partCount: number;
  stepCount: number;
  lastSegment: PersistedSegmentSummary | null;
  chainCount: number;
  facts: TranscriptFacts;
  lastText: string | null;
  pendingClientTools: TranscriptPendingClientTool[];
  outcome: TranscriptOutcome | null;
  latestProgress: TranscriptProgress | null;
  latestActivity: TranscriptLatestActivity | null;
  citations: TranscriptWebSearchSource[];
  inlineAttachmentIds: string[];
  fileChangeFingerprints: string[];
}

export type TranscriptSegmentRowKind = TranscriptSegmentKind | "footer";

export interface TranscriptParentEvent {
  id: string;
  sortPath: string;
}

export interface TranscriptSegmentRow {
  id: string;
  conversationId: string;
  assistantMessageId: string;
  anchor: number;
  kind: TranscriptSegmentRowKind;
  complete: boolean;
  firstStepIndex: number;
  lastStepIndex: number;
  part: TranscriptPart | null;
  summary: TranscriptChainSummary | null;
}

export interface TranscriptSegmentEventRow {
  id: string;
  conversationId: string;
  parentId: string;
  sortPath: string;
  assistantSegmentId: string;
}

export interface TranscriptItemRow {
  id: string;
  conversationId: string;
  assistantMessageId: string;
  segmentId: string | null;
  partIndex: number;
  stepIndex: number;
  type: string;
  toolCallId: string | null;
  hidden: boolean;
  preview: TranscriptItemPreview;
}

export interface TranscriptItemDetailRow {
  itemId: string;
  conversationId: string;
  part: TranscriptPart;
}

export interface TranscriptItemOutputRow {
  itemId: string;
  conversationId: string;
  output: unknown;
}

export interface StoredTranscriptItemDetail {
  detail: TranscriptItemDetailRow;
  output: Option.Option<TranscriptItemOutputRow>;
}

export interface StoredToolOutputMarker {
  outputStored: true;
  bytes: number;
}

export interface StoredToolOutputPreview extends StoredToolOutputMarker {
  preview: string;
}

export interface StoredWebSearchSource {
  url: string;
  title?: string;
  publishedDate?: string;
}

export interface StoredConnectorCall extends ConnectorExecuteItemFields {
  index: number;
  tool_slug?: string;
  successful: boolean;
  error?: string;
  itemCount?: number;
  preview?: string;
  response?: { data: { citations: ReadonlyArray<StoredWebSearchSource> } };
}

export interface StoredConnectorOutput extends StoredToolOutputMarker {
  successful?: boolean;
  error?: string;
  data: {
    results: ReadonlyArray<StoredConnectorCall>;
    total_count?: number;
    success_count?: number;
    error_count?: number;
  };
}

export type StoredToolOutput = StoredConnectorOutput | StoredToolOutputPreview;

export interface TranscriptMessageColumns {
  persistedSteps: number;
  persistedParts: number;
  transcriptSummary: TranscriptSummary;
  schemaVersion: 2;
}

export interface TranscriptRows {
  segments: TranscriptSegmentRow[];
  events: TranscriptSegmentEventRow[];
  items: TranscriptItemRow[];
  details: TranscriptItemDetailRow[];
  message: TranscriptMessageColumns;
}

export type TranscriptTierRows = Pick<TranscriptRows, "segments" | "events" | "items" | "details">;

export interface HarnessPartShape {
  readonly type: string;
  readonly toolName?: string;
  readonly state?: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly providerExecuted?: boolean;
}

export interface TranscriptDiffStats {
  additions: number;
  deletions: number;
}

export type CodexPatchOperation = "Add" | "Delete" | "Update";

export interface CodexPatchSection {
  operation: CodexPatchOperation;
  path: string;
  movePath?: string;
  lines: string[];
}

export interface CodexPatchFile extends TranscriptDiffStats {
  operation: CodexPatchOperation;
  path: string;
  movePath?: string;
}

export type CodexFileChangeEvent = "create" | "modify" | "delete";

export interface CodexFileChange {
  event: CodexFileChangeEvent;
  path: string;
}

export type ShellRead =
  | { readonly kind: "read"; readonly path: string }
  | { readonly kind: "search"; readonly query?: string; readonly path?: string }
  | { readonly kind: "list"; readonly path?: string };

export type ShellFlag = readonly [name: string, value: string | undefined];

export interface ParsedShellArgs {
  readonly flags: ReadonlyArray<ShellFlag>;
  readonly positionals: ReadonlyArray<string>;
}
