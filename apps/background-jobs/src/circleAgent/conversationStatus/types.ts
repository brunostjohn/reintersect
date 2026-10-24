import type { ConversationPhase } from "@reintersect/effect/schema";
import type { Record } from "effect";
import type { CircleAgentActionRecord, CircleAgentFailureCategory } from "#circleAgent/turnTypes";
import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { Context, Data } from "effect";

export interface CircleStatusOption {
  readonly id: string;
  readonly label: string;
  readonly phase: ConversationPhase;
}

export interface ConversationStatusTurn {
  readonly organizationId: string;
  readonly circleId: string;
  readonly postId: string;
  readonly allowedCircleIds: ReadonlyArray<string>;
  readonly statuses: ReadonlyArray<CircleStatusOption>;
  readonly requestMovable: boolean;
}

export class CircleAgentStatusTurn extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentStatusTurn",
)<CircleAgentStatusTurn, ConversationStatusTurn>() {}

export interface StatusChoice {
  readonly status: string;
  readonly phase: ConversationPhase;
  readonly circleStatusId: string | null;
  readonly label: string;
}

export type StatusRefusalReason = "unknown" | "needsDecision";

export interface ResolveStatusOptions {
  readonly requested: string;
  readonly statuses: ReadonlyArray<CircleStatusOption>;
  readonly hasDecision: boolean;
}

export interface StatusTarget {
  readonly postId: string;
  readonly title: string;
  readonly hasDecision: boolean;
}

export interface StatusChangeOptions {
  readonly turn: ConversationStatusTurn;
  readonly target: StatusTarget;
  readonly changeId: string;
  readonly correctionId: string;
}

export interface WriteStatusOptions extends StatusChangeOptions {
  readonly choice: StatusChoice;
}

export interface StatusWriteFailure {
  readonly message: string;
  readonly category: CircleAgentFailureCategory;
}

export type TargetRefusal = Data.TaggedEnum<{
  NotFound: Record.ReadonlyRecord<never, never>;
  OtherCircle: { readonly circleName: string };
}>;

export const TargetRefusal = Data.taggedEnum<TargetRefusal>();

export interface FilingTurn {
  readonly postId: string;
  readonly sourceReplyId: string | null;
}

export interface FiledPlacementOptions {
  readonly turn: FilingTurn;
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
}

export interface FileStatusRequestOptions extends FiledPlacementOptions {
  readonly turn: FilingTurn & { readonly id: string; readonly agentReplyId: string };
  readonly member: AgentWriteMember;
  readonly circleId: string;
}

export interface FiledRequest {
  readonly postId: string;
  readonly threadRootId: string;
}
