import type { Prisma } from "@reintersect/database";
import type { StoryGate } from "@reintersect/effect/schema";
import type { DateTime, Option } from "effect";
import type { StoryEvidenceEntry, StoryPass } from "#stories/write/types";

export const STORY_EVIDENCE_SOURCE_SELECT = {
  storyId: true,
  kind: true,
  sourceKey: true,
  state: true,
  gateKey: true,
  postId: true,
  callId: true,
  decisionId: true,
  agentConversationId: true,
  codingSessionId: true,
  dmFirstMessageId: true,
  createdAt: true,
  stateChangedAt: true,
} satisfies Prisma.StorySourceSelect;

export type StoryEvidenceSourceRow = Prisma.StorySourceGetPayload<{
  select: typeof STORY_EVIDENCE_SOURCE_SELECT;
}>;

export interface EvidenceSource extends StoryEvidenceSourceRow {
  readonly gate: StoryGate | null;
}

export interface EvidenceDraft extends Omit<StoryEvidenceEntry, "key"> {
  readonly id: string;
}

export interface EvidenceLoadOptions {
  readonly organizationId: string;
  readonly sources: ReadonlyArray<EvidenceSource>;
  readonly since: Option.Option<DateTime.Utc>;
}

export interface EvidenceMoment {
  readonly postId: string;
  readonly at: DateTime.Utc;
  readonly messageIds: ReadonlyArray<string>;
}

export interface WaitingOnMember {
  readonly postId: string;
  readonly memberId: string;
}

export interface MessageCandidate {
  readonly draft: EvidenceDraft;
  readonly postId: string;
  readonly messageId: string;
  readonly replyCount: number;
  readonly reactionCount: number;
}

export interface MomentEvidence {
  readonly drafts: ReadonlyArray<EvidenceDraft>;
  readonly moments: ReadonlyArray<EvidenceMoment>;
}

export interface CardEvidence {
  readonly drafts: ReadonlyArray<EvidenceDraft>;
  readonly waitingOn: ReadonlyArray<WaitingOnMember>;
}

export interface GatherEvidenceOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly since: Option.Option<DateTime.Utc>;
  readonly sources: ReadonlyArray<StoryEvidenceSourceRow>;
}
