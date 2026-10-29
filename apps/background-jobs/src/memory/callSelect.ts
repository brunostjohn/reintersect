import type { Prisma } from "@reintersect/database";
import { Option } from "effect";

export const CALL_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  createdById: true,
  createdAt: true,
  startedAt: true,
  timelineOriginMs: true,
  transcriptVersion: true,
  summary: true,
  summaryTranscriptVersion: true,
  createdBy: { select: { userId: true, timeZone: true } },
  team: { select: { name: true, visibility: true, org: { select: { name: true } } } },
  post: { select: { id: true, authorId: true, title: true, content: true, createdAt: true } },
  participants: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      kind: true,
      memberId: true,
      personId: true,
      deviceParticipantId: true,
      voiceIndex: true,
      voiceResolution: true,
      guestName: true,
      firstJoinedAt: true,
      actor: { select: { externalWorkspaceName: true } },
      person: { select: { name: true, kind: true } },
      member: {
        select: {
          id: true,
          deactivated: true,
          timeZone: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
  },
  chatMessages: {
    orderBy: { createdAt: "asc" },
    select: { participantId: true, body: true, createdAt: true },
  },
} satisfies Prisma.CallSelect;

type MemoryCallPayload = Prisma.CallGetPayload<{ select: typeof CALL_SELECT }>;

export interface MemoryCall extends Omit<MemoryCallPayload, "teamId" | "postId" | "team" | "post"> {
  readonly teamId: string;
  readonly postId: string;
  readonly team: NonNullable<MemoryCallPayload["team"]>;
  readonly post: NonNullable<MemoryCallPayload["post"]>;
}

export const circleMemoryCall = ({ teamId, postId, team, post, ...row }: MemoryCallPayload) =>
  Option.map(
    Option.all({
      teamId: Option.fromNullable(teamId),
      postId: Option.fromNullable(postId),
      team: Option.fromNullable(team),
      post: Option.fromNullable(post),
    }),
    (scope): MemoryCall => ({ ...row, ...scope }),
  );

export const SEGMENT_SELECT = {
  id: true,
  seq: true,
  participantId: true,
  startMs: true,
  endMs: true,
  text: true,
} satisfies Prisma.CallTranscriptSegmentSelect;

export type CallSegment = Prisma.CallTranscriptSegmentGetPayload<{ select: typeof SEGMENT_SELECT }>;

export const MIRROR_CALL_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  createdAt: true,
  startedAt: true,
  timelineOriginMs: true,
  summary: true,
  summaryAt: true,
  summaryTranscriptVersion: true,
  createdBy: { select: { id: true, userId: true } },
  participants: {
    select: {
      id: true,
      kind: true,
      memberId: true,
      personId: true,
      voiceResolution: true,
      guestName: true,
      firstJoinedAt: true,
      createdAt: true,
      member: {
        select: {
          id: true,
          deactivated: true,
          user: { select: { name: true, firstName: true, lastName: true } },
        },
      },
      person: { select: { memberId: true } },
    },
  },
} satisfies Prisma.CallSelect;

type MirrorCallPayload = Prisma.CallGetPayload<{ select: typeof MIRROR_CALL_SELECT }>;

export interface MirrorCall extends Omit<MirrorCallPayload, "teamId" | "postId"> {
  readonly teamId: string;
  readonly postId: string;
}

export const circleMirrorCall = ({ teamId, postId, ...row }: MirrorCallPayload) =>
  Option.map(
    Option.all({ teamId: Option.fromNullable(teamId), postId: Option.fromNullable(postId) }),
    (scope): MirrorCall => ({ ...row, ...scope }),
  );

export type MirrorParticipant = MirrorCall["participants"][number];

export const MIRROR_SEGMENT_SELECT = {
  id: true,
  seq: true,
  participantId: true,
  startMs: true,
  text: true,
} satisfies Prisma.CallTranscriptSegmentSelect;

export type MirrorSegment = Prisma.CallTranscriptSegmentGetPayload<{
  select: typeof MIRROR_SEGMENT_SELECT;
}>;
