import type { Prisma } from "@reintersect/database";
import { Option } from "effect";
import { SEGMENT_SELECT } from "#memory/callSelect";

export const DECISION_CALL_SELECT = {
  id: true,
  postId: true,
  title: true,
  createdAt: true,
  startedAt: true,
  endedAt: true,
  timelineOriginMs: true,
  transcriptVersion: true,
  processingStatus: true,
  processingFailure: true,
  degraded: true,
  degradedGapMinutes: true,
  summary: true,
  summaryTranscriptVersion: true,
  team: { select: { slug: true } },
  _count: { select: { offRecordPeriods: true } },
} satisfies Prisma.CallSelect;

type DecisionCallPayload = Prisma.CallGetPayload<{ select: typeof DECISION_CALL_SELECT }>;

export interface DecisionCallRow extends Omit<DecisionCallPayload, "postId" | "team"> {
  readonly postId: string;
  readonly team: NonNullable<DecisionCallPayload["team"]>;
}

export const circleDecisionCall = ({ postId, team, ...row }: DecisionCallPayload) =>
  Option.map(
    Option.all({ postId: Option.fromNullable(postId), team: Option.fromNullable(team) }),
    (scope): DecisionCallRow => ({ ...row, ...scope }),
  );

export const DECISION_CALL_SEGMENT_SELECT = {
  ...SEGMENT_SELECT,
  participant: {
    select: {
      kind: true,
      guestName: true,
      memberId: true,
      personId: true,
      voiceIndex: true,
      voiceResolution: true,
      actor: { select: { externalWorkspaceName: true } },
      person: { select: { name: true } },
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.CallTranscriptSegmentSelect;

export type DecisionCallSegment = Prisma.CallTranscriptSegmentGetPayload<{
  select: typeof DECISION_CALL_SEGMENT_SELECT;
}>;

export interface DecisionCallPartsSource {
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly transcriptVersion: number;
  readonly timelineOriginMs: number;
}
