import type {
  CallDebriefCandidateGroup,
  CallDebriefConversation,
  CallDebriefCounterpart,
  CallDebriefParticipant,
  CallDebriefReplacement,
  CallDebriefSegment,
  CallDebriefWireGeneration,
  CallSummary,
} from "@reintersect/calls";
import type { Effect } from "effect";

export interface DebriefMemorySource {
  readonly callId: string | null;
  readonly label: string;
  readonly observedAt: Date;
}

export interface DebriefMemory {
  readonly id: string;
  readonly group: CallDebriefCandidateGroup;
  readonly text: string;
  readonly dueAt: Date | null;
  readonly source: DebriefMemorySource;
  readonly replacedBy: CallDebriefReplacement | null;
  readonly company: string | null;
}

export interface DebriefContext {
  readonly circleName: string;
  readonly callTitle: string;
  readonly heldAt: Date;
  readonly timeZone: string;
  readonly now: Date;
  readonly consistencyEnabled: boolean;
  readonly summary: CallSummary;
  readonly participants: readonly CallDebriefParticipant[];
  readonly segments: readonly CallDebriefSegment[];
  readonly conversation: CallDebriefConversation;
  readonly counterparts: readonly CallDebriefCounterpart[];
  readonly memories: readonly DebriefMemory[];
}

export interface CallDebriefGeneration {
  readonly value: CallDebriefWireGeneration;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number | null;
}

export type CallDebriefGenerate<E, R> = (
  prompt: string,
) => Effect.Effect<CallDebriefGeneration, E, R>;

export interface DebriefCircle {
  readonly organizationId: string;
  readonly teamId: string;
  readonly callId: string;
}
