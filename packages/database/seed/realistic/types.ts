import type { StatusPhase } from "@reintersect/chat-structuring/contract";
import type { Option } from "effect";

export interface PhaseOp {
  readonly kind: "phase";
  readonly key: string;
  readonly atMs: number;
  readonly toPhase: StatusPhase;
  readonly source: "machine" | "person";
  readonly actorMemberId: string | null;
  readonly evidenceAt: number;
  readonly why: string | null;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly changeId: string;
}

export interface UpdateOp {
  readonly kind: "update";
  readonly key: string;
  readonly atMs: number;
  readonly titleText: Option.Option<string>;
  readonly whereStands: Option.Option<string>;
}

export interface AgreementOp {
  readonly kind: "agreement";
  readonly key: string;
  readonly atMs: number;
  readonly statement: string;
  readonly messageId: string | null;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly score: number;
}

export interface PlacementOp {
  readonly messageId: string;
  readonly target: Option.Option<string>;
  readonly atMs: number;
}

export interface OpenedConversation {
  readonly key: string;
  readonly postId: string;
  readonly atMs: number;
}

export interface RenameOp {
  readonly kind: "rename";
  readonly key: string;
  readonly atMs: number;
  readonly title: string;
}

export interface DecisionOp {
  readonly kind: "decision";
  readonly key: string;
  readonly atMs: number;
  readonly decisionId: string;
  readonly title: string;
  readonly actorMemberId: string | null;
}

export interface DismissOp {
  readonly kind: "dismiss";
  readonly key: string;
  readonly atMs: number;
  readonly memberId: string;
}

export interface SweepOp {
  readonly kind: "sweep";
  readonly key: string;
  readonly atMs: number;
  readonly changeId: string;
}

export type CardOp = PhaseOp | UpdateOp | AgreementOp | RenameOp | DecisionOp | DismissOp | SweepOp;

export type LabelOp =
  | {
      readonly kind: "move";
      readonly atMs: number;
      readonly messageId: string;
      readonly target: Option.Option<string>;
    }
  | {
      readonly kind: "split";
      readonly atMs: number;
      readonly messageId: string;
      readonly into: string;
    }
  | { readonly kind: "merge"; readonly atMs: number; readonly from: string; readonly into: string };
