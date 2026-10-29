import type { Prisma } from "../generatedClient/client";
import type { ConnectPeerStatus, SharePermission, TeamRole } from "../generatedClient/enums";
import { isCircleAgentReader } from "./circleAgent";

export interface ActivitySession {
  memberId: string;
  orgId: string;
  userId: string;
  readonly grantCircleId?: string;
  readonly grantCircleIds?: ReadonlyArray<string>;
}

export const READABLE_SHARE_PERMISSIONS: SharePermission[] = ["read", "readWrite"];

export const WRITABLE_SHARE_PERMISSIONS: SharePermission[] = ["readWrite"];

export const activeSessionMemberWhere = (session: ActivitySession): Prisma.MemberWhereInput => ({
  id: session.memberId,
  organizationId: session.orgId,
  userId: session.userId,
  deactivated: false,
});

const activeSessionTeamMemberWhere = (session: ActivitySession): Prisma.TeamMemberWhereInput => ({
  memberId: session.memberId,
  disabled: false,
  member: activeSessionMemberWhere(session),
});

const RECEIVING_PEER_STATUSES: ConnectPeerStatus[] = ["active", "paused"];

const READER_PUBLIC_CIRCLE_WHERE = {
  visibility: "public",
  external: false,
  kind: "chat",
  OR: [
    { connectPeer: { is: null } },
    { connectPeer: { is: { status: { notIn: RECEIVING_PEER_STATUSES } } } },
  ],
} satisfies Prisma.TeamWhereInput;

export const circleAgentReaderCircleWhere = ({
  orgId,
  grantCircleId,
  grantCircleIds = [],
}: ActivitySession): Prisma.TeamWhereInput => ({
  orgId,
  OR: [
    READER_PUBLIC_CIRCLE_WHERE,
    ...(grantCircleId ? [{ id: grantCircleId }] : []),
    ...(grantCircleIds.length > 0 ? [{ id: { in: [...grantCircleIds] } }] : []),
  ],
});

export const teamAccessibleBy = (session: ActivitySession): Prisma.TeamWhereInput =>
  isCircleAgentReader(session)
    ? circleAgentReaderCircleWhere(session)
    : {
        orgId: session.orgId,
        teamMembers: { some: activeSessionTeamMemberWhere(session) },
      };

const agentConversationWithGrant = (
  session: ActivitySession,
  permissions: SharePermission[],
): Prisma.MemberAgentConversationWhereInput => ({
  deletedAt: null,
  parentId: null,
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

export const AGENT_MEMORY_CURRENT_WHERE = {
  supersededAt: null,
  forgottenAt: null,
  retiredAt: null,
} satisfies Prisma.AgentMemoryWhereInput;

const CIRCLE_MEMORY_DELETE_ROLES: TeamRole[] = ["owner", "admin"];

const activeSessionWorkspaceWhere = (session: ActivitySession): Prisma.OrganizationWhereInput =>
  isCircleAgentReader(session)
    ? { id: session.orgId }
    : { members: { some: activeSessionMemberWhere(session) } };

const memberMemoryArm = (session: ActivitySession): Prisma.AgentMemoryWhereInput => ({
  scopeKind: "member",
  memberId: session.memberId,
  member: activeSessionMemberWhere(session),
});

const workspaceMemoryArm = (session: ActivitySession): Prisma.AgentMemoryWhereInput => ({
  scopeKind: "workspace",
  organization: activeSessionWorkspaceWhere(session),
});

const repositoryMemoryArm = (session: ActivitySession): Prisma.AgentMemoryWhereInput => ({
  scopeKind: "repository",
  repositoryAvailable: true,
  organization: activeSessionWorkspaceWhere(session),
});

const circleMemoryArm = (team: Prisma.TeamWhereInput): Prisma.AgentMemoryWhereInput => ({
  scopeKind: "circle",
  team,
});

const teamMemoryDeletableBy = (session: ActivitySession): Prisma.TeamWhereInput => ({
  orgId: session.orgId,
  teamMembers: {
    some: { ...activeSessionTeamMemberWhere(session), role: { in: CIRCLE_MEMORY_DELETE_ROLES } },
  },
});

export const agentMemoryAccessibleBy = (
  session: ActivitySession,
): Prisma.AgentMemoryWhereInput => ({
  organizationId: session.orgId,
  OR: [
    memberMemoryArm(session),
    circleMemoryArm(teamAccessibleBy(session)),
    workspaceMemoryArm(session),
    repositoryMemoryArm(session),
  ],
});

const WORKSPACE_MEMORY_DELETE_ROLES = ["owner", "admin"];

const workspaceMemoryDeletableBy = (session: ActivitySession): Prisma.OrganizationWhereInput => ({
  members: {
    some: { ...activeSessionMemberWhere(session), role: { in: WORKSPACE_MEMORY_DELETE_ROLES } },
  },
});

const sharedMemoryOwnArm = (session: ActivitySession): Prisma.AgentMemoryWhereInput => ({
  scopeKind: { in: ["circle", "workspace", "repository"] },
  OR: [
    { provenance: { some: { authorMemberId: session.memberId } } },
    { aboutMemberId: session.memberId },
  ],
  AND: [
    {
      OR: [
        circleMemoryArm(teamAccessibleBy(session)),
        workspaceMemoryArm(session),
        repositoryMemoryArm(session),
      ],
    },
  ],
});

export const agentMemoryDeletableBy = (session: ActivitySession): Prisma.AgentMemoryWhereInput => ({
  organizationId: session.orgId,
  OR: [
    memberMemoryArm(session),
    circleMemoryArm(teamMemoryDeletableBy(session)),
    { scopeKind: "workspace", organization: workspaceMemoryDeletableBy(session) },
    {
      scopeKind: "repository",
      repositoryAvailable: true,
      organization: workspaceMemoryDeletableBy(session),
    },
    sharedMemoryOwnArm(session),
  ],
});

export interface AgentMemoryPair {
  readonly memberAId: string;
  readonly memberBId: string;
}

const pairMemoryArms = (
  session: ActivitySession,
  pairs: ReadonlyArray<AgentMemoryPair>,
): Prisma.AgentMemoryWhereInput[] =>
  pairs
    .filter(
      ({ memberAId, memberBId }) =>
        memberAId === session.memberId || memberBId === session.memberId,
    )
    .map(({ memberAId, memberBId }) => ({
      scopeKind: "pair" as const,
      pairMemberAId: memberAId,
      pairMemberBId: memberBId,
      organization: activeSessionWorkspaceWhere(session),
    }));

export const agentMemoryAccessibleInPairs = (
  session: ActivitySession,
  pairs: ReadonlyArray<AgentMemoryPair>,
): Prisma.AgentMemoryWhereInput => {
  const arms = pairMemoryArms(session, pairs);

  return arms.length === 0
    ? agentMemoryAccessibleBy(session)
    : { organizationId: session.orgId, OR: [agentMemoryAccessibleBy(session), ...arms] };
};

export const agentMemoryDeletableInPairs = (
  session: ActivitySession,
  pairs: ReadonlyArray<AgentMemoryPair>,
): Prisma.AgentMemoryWhereInput => {
  const arms = pairMemoryArms(session, pairs);

  return arms.length === 0
    ? agentMemoryDeletableBy(session)
    : { organizationId: session.orgId, OR: [agentMemoryDeletableBy(session), ...arms] };
};

export const agentMemoryScopeWhere = (
  session: ActivitySession,
  scopeKey: string,
): Prisma.AgentMemoryWhereInput => ({
  ...agentMemoryAccessibleBy(session),
  scopeKey,
});
