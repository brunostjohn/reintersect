import type { Array } from "effect";

export interface ProposalChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly activeDaysInWindow: number | null;
  readonly isArchived: boolean;
  readonly isPrivate: boolean;
  readonly isGeneral: boolean;
  readonly memberSourceIds: ReadonlyArray<string>;
  readonly sourceCreatedAtMs: number | null;
  readonly newestMessageAtMs: number | null;
}

export type ProposalSkipReason = "archived" | "empty" | "botFeed" | "private" | "inactive";

export interface ProposalSkip {
  readonly channelId: string;
  readonly reason: ProposalSkipReason;
}

export interface NormalizedProposalGroup {
  readonly name: string;
  readonly emoji: string;
  readonly channelIds: Array.NonEmptyReadonlyArray<string>;
  readonly reason: string;
  readonly isGeneral: boolean;
}

export interface NormalizedProposalFold {
  readonly channelId: string;
  readonly groupIndex: number;
  readonly reason: string;
}

export interface NormalizedProposal {
  readonly groups: ReadonlyArray<NormalizedProposalGroup>;
  readonly folds: ReadonlyArray<NormalizedProposalFold>;
  readonly skipped: ReadonlyArray<ProposalSkip>;
}
