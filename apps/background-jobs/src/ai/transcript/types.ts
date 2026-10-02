import type { PrismaService } from "@reintersect/database";
import type {
  diffTranscriptRows,
  TranscriptItemDetailRow,
  TranscriptItemRow,
  TranscriptMessageColumns,
  TranscriptParentEvent,
  TranscriptPart,
  TranscriptRows,
  TranscriptSegmentEventRow,
  TranscriptSegmentRow,
  TranscriptStepFold,
} from "@reintersect/database/agentTranscript";
import type { UIMessage } from "ai";
import type { Effect, Option } from "effect";
import type { AgentUIMessage } from "#exports/ai/index";
import type { TranscriptSealFailure } from "./writer";

export type TranscriptRowDiff = ReturnType<typeof diffTranscriptRows>;

export interface FingerprintedRow<Row> {
  readonly row: Row;
  readonly fingerprint: string;
}

export interface CachedSegmentRows {
  readonly anchor: number;
  readonly inputs: string;
  readonly segment: FingerprintedRow<TranscriptSegmentRow>;
  readonly event: FingerprintedRow<TranscriptSegmentEventRow>;
}

export interface CachedItemRows {
  readonly partIndex: number;
  readonly item: FingerprintedRow<TranscriptItemRow>;
  readonly detail: FingerprintedRow<TranscriptItemDetailRow>;
}

export interface WatchedPart {
  readonly partIndex: number;
  readonly json: string;
}

export interface TranscriptRowCache {
  readonly partCount: number;
  readonly fold: TranscriptStepFold;
  readonly watched: ReadonlyArray<WatchedPart>;
  readonly segments: ReadonlyMap<number, CachedSegmentRows>;
  readonly items: ReadonlyMap<number, CachedItemRows>;
}

export interface TranscriptStepRowsOptions {
  readonly conversationId: string;
  readonly parentEvent: TranscriptParentEvent;
  readonly message: {
    readonly id: string;
    readonly parts: readonly TranscriptPart[];
    readonly metadata?: unknown;
  };
  readonly cache: Option.Option<TranscriptRowCache>;
}

export interface DiffFingerprintedRowsOptions {
  readonly previous: ReadonlyMap<string, string>;
  readonly rows: TranscriptRows;
  readonly fingerprints: Map<string, string>;
}

export interface TranscriptRecoveryMark {
  readonly resumedFromStreamId: string;
  readonly at: number;
}

export interface ServerOwnedMetadata {
  readonly recovery?: TranscriptRecoveryMark;
}

export interface TranscriptSeed {
  readonly messageId: string;
  readonly parts: readonly TranscriptPart[];
}

export interface MakeTranscriptWriterOptions {
  readonly conversationId: string;
  readonly streamId: string;
}

export interface TranscriptWriter {
  readonly step: (message: AgentUIMessage) => Effect.Effect<void, never, PrismaService>;
  readonly seal: (
    message: AgentUIMessage,
  ) => Effect.Effect<void, TranscriptSealFailure, PrismaService>;
  readonly reopen: (messageId: string) => Effect.Effect<void>;
}

export interface WrittenTranscript {
  readonly fingerprints: ReadonlyMap<string, string>;
  readonly columns: Option.Option<string>;
  readonly shell: Option.Option<string>;
  readonly serverMetadata: ServerOwnedMetadata;
}

export type TranscriptWriteRequest =
  | { readonly _tag: "Step" }
  | { readonly _tag: "Seal"; readonly completedAt: Date };

export type TranscriptMessageWrite =
  | { readonly _tag: "Step"; readonly shell?: UIMessage }
  | { readonly _tag: "Seal"; readonly shell: UIMessage; readonly completedAt: Date }
  | { readonly _tag: "Revise" };

export interface WriteTranscriptDiffOptions {
  readonly conversationId: string;
  readonly messageId: string;
  readonly diff: TranscriptRowDiff;
  readonly messageColumns: TranscriptMessageColumns;
  readonly messageWrite: TranscriptMessageWrite;
  readonly reopen: boolean;
}

export interface LoadAssistantTranscriptRowsOptions {
  readonly conversationId: string;
  readonly messageId: string;
}

export interface StreamCursorData {
  readonly messageId: string;
  readonly step: number;
  readonly partIndex: number;
}

export interface StreamCursorChunk {
  readonly type: "data-streamCursor";
  readonly transient: true;
  readonly data: StreamCursorData;
}
