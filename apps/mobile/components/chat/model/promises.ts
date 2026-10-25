import type {
  MemberPromiseClosedKind,
  MemberPromiseSource,
  MemberPromiseStatus,
} from "@reintersect/database/zero";
import type { MemberSource } from "./rowSources";

export type PromiseState = "open" | "done" | "dropped";

export type PromiseMessageKey = "dmMessageId" | "chatMessageId";

export type PromiseCitedRef =
  | { readonly source: "dm"; readonly messageId: string; readonly personId: string }
  | { readonly source: "circleChat"; readonly messageId: string };

interface PromiseChange {
  readonly at: number;
  readonly cited: PromiseCitedRef | null;
}

export interface PromiseDoneChange extends PromiseChange {
  readonly kind: "done";
}

export interface PromiseRemovedChange extends PromiseChange {
  readonly kind: "removed";
  readonly reason: MemberPromiseClosedKind | null;
}

export interface PromiseMovedChange extends PromiseChange {
  readonly kind: "moved";
  readonly fromDueAt: number | null;
}

export type PromiseMachineChange = PromiseDoneChange | PromiseRemovedChange | PromiseMovedChange;

export interface PromiseMachineSource {
  readonly dueAt: number | null;
  readonly ownerMemberId: string;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly status: MemberPromiseStatus;
  readonly statusChangedAt: number | null;
  readonly statusChangedById: string | null;
  readonly closedEvidenceMessageId: string | null;
  readonly closedEvidenceSource: MemberPromiseSource | null;
  readonly closedKind: MemberPromiseClosedKind | null;
  readonly movedFromDueAt: number | null;
  readonly movedAt: number | null;
  readonly counterparts: ReadonlyArray<{ readonly memberId: string }>;
}

export interface PromiseSource extends PromiseMachineSource {
  readonly id: string;
  readonly text: string;
  readonly probable: boolean;
  readonly owner?: MemberSource | null | undefined;
}

export interface ChatPromise {
  readonly id: string;
  readonly messageId: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly ownerName: string;
  readonly own: boolean;
  readonly state: PromiseState;
  readonly machine: PromiseMachineChange | null;
  readonly canReopen: boolean;
  readonly probable: boolean;
}

export type ChatPromiseLookup = ReadonlyMap<string, ReadonlyArray<ChatPromise>>;
