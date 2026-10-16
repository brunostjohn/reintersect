import type {
  AgentTaskKind,
  AgentTaskState,
  PrismaConnectionError,
  PrismaDbConstraintError,
  PrismaForeignKeyConstraintError,
  PrismaInputValidationError,
  PrismaMissingRequiredValueError,
  PrismaRelatedRecordNotFoundError,
  PrismaRelationViolationError,
  PrismaService,
  PrismaTransactionConflictError,
  PrismaUniqueConstraintError,
  PrismaValueOutOfRangeError,
  PrismaValueTooLongError,
} from "@reintersect/database";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AgentTurnWaitHoldKind, AnalyticsService } from "@reintersect/effect/services";
import type { UIMessage } from "ai";
import type { Effect, HashMap, HashSet, Option, Ref } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";
import type { TranscriptWriter } from "#ai/transcript/index";

export type HarnessTaskKind = Extract<
  AgentTaskKind,
  "Subagent" | "BackgroundCommand" | "Monitor" | "Command"
>;

export type HarnessTaskEndState = "Completed" | "Failed" | "Cancelled";

export type HarnessTaskSettledState = "Cancelled" | "Lost";

export type SubagentPart = UIMessage["parts"][number];

export interface SandboxFileSlice {
  readonly content: string;
  readonly size: number;
}

export type ReadSandboxFile<E> = (
  path: string,
  fromByte: number,
) => Effect.Effect<SandboxFileSlice, E>;

export type ReadTaskOutputSlice = (
  path: string,
  fromByte: number,
) => Effect.Effect<Option.Option<SandboxFileSlice>>;

export interface HarnessActivityTurn {
  readonly conversationId: string;
  readonly streamId: string;
  readonly agentKind: HarnessKind;
  readonly user: TurnUser;
  readonly assistantMessageId: Ref.Ref<string>;
  readonly secrets: ReadonlyArray<string>;
}

export interface HarnessActivityRecorderOptions<E> extends HarnessActivityTurn {
  readonly readSandboxFile: ReadSandboxFile<E>;
}

export type HarnessActivityWriteError =
  | PrismaConnectionError
  | PrismaDbConstraintError
  | PrismaForeignKeyConstraintError
  | PrismaInputValidationError
  | PrismaMissingRequiredValueError
  | PrismaRelatedRecordNotFoundError
  | PrismaRelationViolationError
  | PrismaTransactionConflictError
  | PrismaUniqueConstraintError
  | PrismaValueOutOfRangeError
  | PrismaValueTooLongError;

export interface ReconcileHarnessTasksOptions {
  readonly sandboxAlive: boolean;
}

export type ToolOutcome =
  | { readonly state: "input-available" }
  | { readonly state: "output-available"; readonly output: unknown }
  | { readonly state: "output-error"; readonly errorText: string };

export interface SubagentToolCall {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly dynamic: boolean;
  readonly providerExecuted: boolean;
  readonly input: unknown;
}

export interface HarnessTaskEnd {
  readonly state: HarnessTaskEndState;
  readonly finishedAt: Date;
  readonly persisted: boolean;
}

export interface HarnessAgentTaskRow {
  readonly id: string;
  readonly state: AgentTaskState;
  readonly finishedAt: Date | null;
}

export interface HarnessTaskActivity {
  readonly writtenAt: Option.Option<number>;
  readonly pending: Option.Option<string>;
  readonly last: Option.Option<string>;
}

export interface HarnessSubagentTranscript {
  readonly parts: ReadonlyArray<SubagentPart>;
  readonly revision: number;
  readonly replacedRevision: number;
  readonly unavailable: boolean;
  readonly calls: HashMap.HashMap<string, SubagentToolCall>;
  readonly lastMessageId: Option.Option<string>;
}

export type CodexStreamKind = "text" | "reasoning";

export interface CodexLiveItem {
  readonly id: string;
  readonly fromMainAgent: boolean;
  readonly parts: ReadonlyArray<SubagentPart>;
  readonly streamed: ReadonlyArray<string>;
  readonly settled: boolean;
}

export interface CodexLiveTurn {
  readonly id: string;
  readonly items: ReadonlyArray<CodexLiveItem>;
}

export interface CodexChildState {
  readonly active: boolean;
  readonly notifies: boolean;
  readonly snapshotted: boolean;
  readonly prefix: ReadonlyArray<SubagentPart>;
  readonly turns: ReadonlyArray<CodexLiveTurn>;
}

export interface SubagentConversationRef {
  readonly conversationId: string;
  readonly messageId: string;
  readonly startedAt: number;
}

export interface OpenedSubagentConversation extends SubagentConversationRef {
  readonly storedParts: ReadonlyArray<SubagentPart>;
}

export type SubagentConversationOpening =
  | { readonly _tag: "Opened"; readonly opened: OpenedSubagentConversation }
  | { readonly _tag: "Unavailable" }
  | { readonly _tag: "Retry" };

export interface HarnessSubagentConversation extends SubagentConversationRef {
  readonly writer: TranscriptWriter;
  readonly writtenRevision: number;
  readonly sealed: boolean;
}

export interface HarnessTaskOutput {
  readonly path: string;
  readonly offset: number;
  readonly storedBytes: number;
  readonly nextCursor: number;
  readonly carry: string;
  readonly truncated: boolean;
}

export interface HarnessTaskState {
  readonly toolCallId: string;
  readonly aliases: HashSet.HashSet<string>;
  readonly taskId: Option.Option<string>;
  readonly rowId: string;
  readonly kind: HarnessTaskKind;
  readonly end: Option.Option<HarnessTaskEnd>;
  readonly activity: HarnessTaskActivity;
  readonly transcript: HarnessSubagentTranscript;
  readonly codex: Option.Option<CodexChildState>;
  readonly subagentConversation: Option.Option<HarnessSubagentConversation>;
  readonly output: Option.Option<HarnessTaskOutput>;
}

export type HarnessTasks = HashMap.HashMap<string, HarnessTaskState>;

export interface HarnessToolCall {
  readonly toolCallId: string;
  readonly toolName: string;
  readonly input: unknown;
}

export interface HarnessToolResult extends HarnessToolCall {
  readonly type: "tool-result" | "tool-error";
  readonly output?: unknown;
  readonly error?: unknown;
  readonly preliminary?: boolean;
}

export type HarnessMonitorCalls = HashMap.HashMap<string, Option.Option<string>>;

export type HarnessTurnWait =
  | { readonly _tag: "Idle" }
  | {
      readonly _tag: "Waiting";
      readonly startedAt: number;
      readonly kinds: ReadonlyArray<AgentTurnWaitHoldKind>;
      readonly woke: boolean;
    }
  | { readonly _tag: "Ended" };

export interface HarnessActivityContext {
  readonly options: HarnessActivityTurn;
  readonly readOutputSlice: ReadTaskOutputSlice;
  readonly tasks: Ref.Ref<HarnessTasks>;
  readonly monitorCalls: Ref.Ref<HarnessMonitorCalls>;
  readonly agentLookups: Ref.Ref<HashSet.HashSet<string>>;
  readonly wait: Ref.Ref<HarnessTurnWait>;
  readonly flushLock: Effect.Semaphore;
  readonly outputLock: Effect.Semaphore;
}

export type HarnessActivityServices = PrismaService | AnalyticsService;

export interface HarnessActivityRecorder {
  readonly onRaw: (rawValue: unknown) => Effect.Effect<void, never, HarnessActivityServices>;
  readonly onToolCall: (
    call: HarnessToolCall,
  ) => Effect.Effect<void, never, HarnessActivityServices>;
  readonly onToolResult: (
    result: HarnessToolResult,
  ) => Effect.Effect<void, never, HarnessActivityServices>;
  readonly reconcile: (
    options: ReconcileHarnessTasksOptions,
  ) => Effect.Effect<void, never, HarnessActivityServices>;
}

export interface HarnessTaskOutputChunk {
  readonly cursor: number;
  readonly content: string;
}

export interface HarnessActivityWrite {
  readonly rowId: string;
  readonly activity: string;
}
