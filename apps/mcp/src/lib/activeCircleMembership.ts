import type { Prisma } from "@reintersect/database";

interface ActiveCircleMembershipOptions {
  userId: string;
  workspaceId: string;
}

export const activeCircleMembershipWhere = ({
  userId,
  workspaceId,
}: ActiveCircleMembershipOptions) =>
  ({
    teamMembers: {
      some: {
        disabled: false,
        member: {
          userId,
          organizationId: workspaceId,
          deactivated: false,
        },
      },
    },
  }) satisfies Prisma.TeamWhereInput;
