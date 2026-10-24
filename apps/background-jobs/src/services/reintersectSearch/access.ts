import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";
import { circleAgentReaderCircleWhere, type Prisma } from "@reintersect/database";
import { isCircleAgentReader } from "@reintersect/database/circleAgent";

export const activeCircleWhere = (subject: ReintersectSearchSubject): Prisma.TeamWhereInput =>
  isCircleAgentReader(subject)
    ? circleAgentReaderCircleWhere(subject)
    : {
        orgId: subject.orgId,
        teamMembers: {
          some: {
            disabled: false,
            memberId: subject.memberId,
            member: {
              deactivated: false,
              organizationId: subject.orgId,
              userId: subject.userId,
            },
          },
        },
      };
