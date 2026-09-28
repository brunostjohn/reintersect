import type { Array, Option } from "effect";
import type { SlackChannelSkipReason } from "./schema.ts";

export interface ProposalChannel {
  readonly slackChannelId: string;
  readonly name: string;
  readonly topic: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly activeDaysInWindow: number | null;
  readonly isArchived: boolean;
  readonly isPrivate: boolean;
  readonly isGeneral: boolean;
  readonly memberSlackIds: ReadonlyArray<string>;
  readonly slackCreatedAtMs: number | null;
  readonly newestMessageAtMs: number | null;
}

export interface ProposalSkip {
  readonly channelId: string;
  readonly reason: SlackChannelSkipReason;
}

export interface ClusterHint {
  readonly token: string;
  readonly channelIds: Array.NonEmptyReadonlyArray<string>;
}

export interface FoldHint {
  readonly channelId: string;
  readonly token: string;
}

export interface PreparedProposalInput {
  readonly general: Option.Option<string>;
  readonly candidates: ReadonlyArray<ProposalChannel>;
  readonly overflow: ReadonlyArray<ProposalChannel>;
  readonly skipped: ReadonlyArray<ProposalSkip>;
  readonly clusters: ReadonlyArray<ClusterHint>;
  readonly foldHints: ReadonlyArray<FoldHint>;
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
