import type { Prisma } from "../generatedClient/client";
import type { SharePermission } from "../generatedClient/enums";

export interface ActivitySession {
  memberId: string;
  orgId: string;
  userId: string;
}

export const READABLE_SHARE_PERMISSIONS: SharePermission[] = ["read", "readWrite"];

export const WRITABLE_SHARE_PERMISSIONS: SharePermission[] = ["readWrite"];

export const activeSessionMemberWhere = (session: ActivitySession): Prisma.MemberWhereInput => ({
  id: session.memberId,
  organizationId: session.orgId,
  userId: session.userId,
  deactivated: false,
});

export const activeSessionTeamMemberWhere = (
  session: ActivitySession,
): Prisma.TeamMemberWhereInput => ({
  memberId: session.memberId,
  disabled: false,
  member: activeSessionMemberWhere(session),
});

export const teamAccessibleBy = (session: ActivitySession): Prisma.TeamWhereInput => ({
  orgId: session.orgId,
  teamMembers: { some: activeSessionTeamMemberWhere(session) },
});

const agentConversationWithGrant = (
  session: ActivitySession,
  permissions: SharePermission[],
): Prisma.MemberAgentConversationWhereInput => ({
  deletedAt: null,
  OR: [
    { memberId: session.memberId },
    {
      sharedWithMembers: {
        some: { memberId: session.memberId, permission: { in: permissions } },
      },
    },
    {
      sharedWithCircles: {
        some: { permission: { in: permissions }, team: teamAccessibleBy(session) },
      },
    },
  ],
});

export const agentConversationAccessibleBy = (
  session: ActivitySession,
): Prisma.MemberAgentConversationWhereInput =>
  agentConversationWithGrant(session, READABLE_SHARE_PERMISSIONS);

export const agentConversationWritableBy = (
  session: ActivitySession,
): Prisma.MemberAgentConversationWhereInput =>
  agentConversationWithGrant(session, WRITABLE_SHARE_PERMISSIONS);
