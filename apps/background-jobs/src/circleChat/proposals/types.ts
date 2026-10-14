import type { CircleSkipReason } from "#circleChat/types";

export type StatusProposalSkipReason =
  | CircleSkipReason
  | "proposals_pending"
  | "too_few_conversations";

export type StatusProposalResult =
  | { readonly _tag: "Skipped"; readonly reason: StatusProposalSkipReason }
  | { readonly _tag: "Proposed"; readonly proposedIds: ReadonlyArray<string> };

export interface RunStatusProposalsOptions {
  readonly teamId: string;
  readonly requestKey: string;
}
