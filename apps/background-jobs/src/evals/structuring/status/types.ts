import type {
  ChatMessage,
  SettledOutput,
  StatusOutput,
  StatusPhase,
} from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type {
  ActedMessage,
  AgreementClear,
  SettledAsk,
  SettledAskMark,
  StatusEvidence,
  WorkEvidence,
} from "@reintersect/chat-structuring/status";
import type { Array, Option } from "effect";
import type { CardState } from "#circleChat/cards/types";

export interface RefreshInput {
  readonly atMs: number;
  readonly window: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly acted: ReadonlyArray<ActedMessage>;
}

export interface RefreshOutputs {
  readonly status: Option.Option<StatusOutput>;
  readonly settled: (ask: SettledAsk) => Option.Option<SettledOutput>;
}

export interface CardReading {
  readonly atMs: number;
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly agreedMessageId: string | null;
  readonly ask: Option.Option<SettledAsk>;
  readonly settled: Option.Option<SettledOutput>;
}

export interface SimulateCardOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly evidence: ReadonlyArray<StatusEvidence>;
  readonly refreshes: ReadonlyArray<number>;
  readonly readings: ReadonlyArray<number>;
  readonly outputsAt: (input: RefreshInput) => RefreshOutputs;
}

export interface DoingEntry {
  readonly from: StatusPhase;
  readonly cause: StatusEvidence;
}

export interface SimulatedCard {
  readonly state: CardState;
  readonly doingEntry: Option.Option<DoingEntry>;
  readonly work: ReadonlyArray<WorkEvidence>;
  readonly cleared: Option.Option<AgreementClear>;
  readonly heardSinceMs: number;
  readonly agreedEvidenceMessageIds: ReadonlyArray<string>;
  readonly lastAsk: Option.Option<SettledAskMark>;
  readonly ask: Option.Option<SettledAsk>;
  readonly settled: Option.Option<SettledOutput>;
}

export interface RecordedFields {
  readonly agreedMessageId: string | null;
  readonly evidenceMessageIds: ReadonlyArray<string>;
}
