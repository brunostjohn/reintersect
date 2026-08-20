import type { Prisma } from "@reintersect/database";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";

export const activeCircleWhere = ({ memberId, orgId, userId }: ReintersectSearchSubject) =>
  ({
    orgId,
    teamMembers: {
      some: {
        disabled: false,
        memberId,
        member: {
          deactivated: false,
          organizationId: orgId,
          userId,
        },
      },
    },
  }) satisfies Prisma.TeamWhereInput;
