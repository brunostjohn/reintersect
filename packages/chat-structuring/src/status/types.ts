import type { Array, Option } from "effect";
import type { Act, ChatMessage, SettledProposal, StatusPhase } from "#contract/index";
import type { StatusEvidence } from "./evidence.ts";

export type StatusSetter = "machine" | "person";

export interface StatusState {
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly setBy: StatusSetter;
  readonly setAtMs: number;
  readonly lastActivityAtMs: number;
  readonly openWork: ReadonlyArray<string>;
  readonly decided: boolean;
  readonly agreed: boolean;
  readonly resumePhase: StatusPhase;
  readonly saidInChat: boolean;
  readonly cause: StatusEvidence;
}

export interface StatusChange {
  readonly from: StatusPhase;
  readonly to: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly setBy: StatusSetter;
  readonly cause: StatusEvidence;
}

export interface StatusTransition {
  readonly state: StatusState;
  readonly change: Option.Option<StatusChange>;
}

export interface StatusProposal {
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly openWork: ReadonlyArray<string>;
  readonly decided: boolean;
  readonly agreed: boolean;
  readonly resumePhase: StatusPhase;
  readonly saidInChat: boolean;
}

export interface ActedMessage {
  readonly message: ChatMessage;
  readonly acts: ReadonlyArray<Act>;
  readonly addressedTo: ReadonlyArray<string>;
}

export interface PendingAsk {
  readonly messageId: string;
  readonly askedBy: string;
  readonly addressedTo: Array.NonEmptyReadonlyArray<string>;
}

export interface WaitingEvidence {
  readonly personId: string;
  readonly messageIds: Array.NonEmptyReadonlyArray<string>;
}

export interface FollowUpPing {
  readonly askId: string;
  readonly pingId: string;
  readonly mentions: Array.NonEmptyReadonlyArray<string>;
}

export type ChatWorkShape = "finished" | "answered" | "fulfilled" | "doing";

export interface ChatWorkEvidence {
  readonly messageIds: Array.NonEmptyReadonlyArray<string>;
  readonly endsAt: number;
  readonly shape: ChatWorkShape;
}

export interface RoomAsk {
  readonly messageId: string;
  readonly askedBy: string;
  readonly cued: boolean;
}

export interface AgreedCandidate {
  readonly proposalId: string;
  readonly proposerId: string;
  readonly implied: boolean;
  readonly supporters: Array.NonEmptyReadonlyArray<string>;
  readonly evidenceMessageIds: Array.NonEmptyReadonlyArray<string>;
  readonly reactionSupporters: ReadonlyArray<string>;
  readonly disputed: boolean;
}

export interface AgreedProposal {
  readonly proposal: SettledProposal;
  readonly candidate: AgreedCandidate;
  readonly reachedAtMs: number;
}

export interface TimedReaction {
  readonly messageId: string;
  readonly emoji: string;
  readonly actorId: string;
  readonly atMs: number;
}

export type AgreementSignalKind = "agreement" | "reaction" | "affirmative";

export interface AgreementSignal {
  readonly kind: AgreementSignalKind;
  readonly messageId: string;
  readonly targetId: string;
  readonly actorId: string;
  readonly atMs: number;
}

export type SettledTrigger = "candidate" | "signal";

export type SettledAsk =
  | { readonly trigger: "candidate"; readonly candidate: AgreedCandidate }
  | {
      readonly trigger: "signal";
      readonly signals: Array.NonEmptyReadonlyArray<AgreementSignal>;
    };

export interface SettledAskMark {
  readonly atMs: number;
  readonly heardThroughMs: number;
}

export type StatusViolation =
  | "unknownStatus"
  | "notInferable"
  | "waitingWithoutPeople"
  | "peopleWithoutWaiting"
  | "roomWithoutWaiting"
  | "unknownEvidence"
  | "evidenceMissesPerson"
  | "roomWithoutOpenAsk"
  | "doneWithoutFinish"
  | "doneWithoutAck"
  | "doneReopened"
  | "doingWithoutWork"
  | "doingFinished";

export type SettledViolation =
  | "unknownMessage"
  | "tooManyProposals"
  | "duplicateProposal"
  | "notAfterProposal"
  | "emptyStatement";
