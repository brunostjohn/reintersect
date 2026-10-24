import type { Prisma } from "@reintersect/database";
import type { AgentMessageAccess } from "./types.ts";
import { Effect, Option } from "effect";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import { agentConversationAccessWhere } from "#ai/tools/conversationAccess";

const NO_CIRCLES = { id: { in: [] } } satisfies Prisma.TeamWhereInput;

export const audienceCircleWhere = ({ audience, viewer }: AgentMessageAccess) =>
  Option.match(viewer, {
    onNone: () =>
      Effect.succeed<Prisma.TeamWhereInput>(
        Audience.$is("Circle")(audience)
          ? { id: { in: [...audience.allowedCircleIds] } }
          : NO_CIRCLES,
      ),
    onSome: (subject) =>
      readableCircleWhere(subject).pipe(Effect.provideService(ToolAudience, audience)),
  });

export const audienceAgentConversationWhere = ({ audience, viewer }: AgentMessageAccess) =>
  Option.map(
    viewer,
    (subject): Prisma.MemberAgentConversationWhereInput =>
      Audience.$is("Circle")(audience)
        ? {
            deletedAt: null,
            parentId: null,
            organizationId: subject.orgId,
            sharedWithCircles: {
              some: { team: { id: { in: [...audience.allowedCircleIds] } } },
            },
          }
        : agentConversationAccessWhere(subject),
  );
