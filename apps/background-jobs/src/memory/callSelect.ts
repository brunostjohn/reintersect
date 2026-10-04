import type { Prisma } from "@reintersect/database";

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
  team: { select: { name: true, org: { select: { name: true } } } },
  post: { select: { id: true, authorId: true, title: true, content: true, createdAt: true } },
  participants: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      kind: true,
      memberId: true,
      guestName: true,
      firstJoinedAt: true,
      actor: { select: { externalWorkspaceName: true } },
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

export type MemoryCall = Prisma.CallGetPayload<{ select: typeof CALL_SELECT }>;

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
    },
  },
} satisfies Prisma.CallSelect;

export type MirrorCall = Prisma.CallGetPayload<{ select: typeof MIRROR_CALL_SELECT }>;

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
