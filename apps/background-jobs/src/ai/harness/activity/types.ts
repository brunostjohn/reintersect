import type {
  AgentTaskKind,
  AgentTaskPartChunkPartsPayload,
  PrismaConnectionError,
  PrismaDbConstraintError,
  PrismaForeignKeyConstraintError,
  PrismaInputValidationError,
  PrismaMissingRequiredValueError,
  PrismaRelatedRecordNotFoundError,
  PrismaService,
  PrismaTransactionConflictError,
  PrismaUniqueConstraintError,
  PrismaValueOutOfRangeError,
  PrismaValueTooLongError,
} from "@reintersect/database";
import type { Effect, HashMap, Option, Ref } from "effect";

export type HarnessTaskKind = Extract<AgentTaskKind, "Subagent" | "BackgroundCommand">;

export type HarnessTaskEndState = "Completed" | "Failed" | "Cancelled";

export type HarnessTaskSettledState = "Cancelled" | "Lost";

export type SubagentPart = AgentTaskPartChunkPartsPayload[number];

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

export interface HarnessTaskActivity {
  readonly writtenAt: Option.Option<number>;
  readonly pending: Option.Option<string>;
  readonly last: Option.Option<string>;
}

export interface HarnessSubagentTranscript {
  readonly pending: ReadonlyArray<SubagentPart>;
  readonly nextCursor: number;
  readonly calls: HashMap.HashMap<string, SubagentToolCall>;
  readonly lastMessageId: Option.Option<string>;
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
  readonly taskId: Option.Option<string>;
  readonly rowId: string;
  readonly kind: HarnessTaskKind;
  readonly end: Option.Option<HarnessTaskEnd>;
  readonly activity: HarnessTaskActivity;
  readonly transcript: HarnessSubagentTranscript;
  readonly output: Option.Option<HarnessTaskOutput>;
}

export type HarnessTasks = HashMap.HashMap<string, HarnessTaskState>;

export interface HarnessActivityContext {
  readonly options: HarnessActivityTurn;
  readonly readOutputSlice: ReadTaskOutputSlice;
  readonly tasks: Ref.Ref<HarnessTasks>;
  readonly flushLock: Effect.Semaphore;
  readonly outputLock: Effect.Semaphore;
}

export interface HarnessActivityRecorder {
  readonly onRaw: (rawValue: unknown) => Effect.Effect<void, never, PrismaService>;
  readonly reconcile: (
    options: ReconcileHarnessTasksOptions,
  ) => Effect.Effect<void, never, PrismaService>;
}

export interface HarnessTaskOutputChunk {
  readonly cursor: number;
  readonly content: string;
}

export interface HarnessTaskPartsChunk {
  readonly rowId: string;
  readonly cursor: number;
  readonly parts: ReadonlyArray<SubagentPart>;
}

export interface HarnessTaskPartsBatch extends HarnessTaskPartsChunk {
  readonly toolCallId: string;
}

export interface HarnessActivityWrite {
  readonly rowId: string;
  readonly activity: string;
}
