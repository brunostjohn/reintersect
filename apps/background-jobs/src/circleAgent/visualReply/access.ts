import type { Prisma } from "@reintersect/database";
import type { VisualReplyAudience } from "./types.ts";
import { Effect } from "effect";
import { callsBetweenWhere } from "#ai/calls/access";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";

export const audienceCircleWhere = ({ reader, scope }: VisualReplyAudience) =>
  readableCircleWhere(reader).pipe(Effect.provideService(ToolAudience, scope));

export const audienceCallWhere = ({ scope }: VisualReplyAudience, team: Prisma.TeamWhereInput) =>
  Audience.$match(scope, {
    Caller: (): Prisma.CallWhereInput => ({ team }),
    Circle: (): Prisma.CallWhereInput => ({ team }),
    Pair: ({ memberIds }): Prisma.CallWhereInput => ({
      OR: [{ team }, callsBetweenWhere(memberIds)],
    }),
  });
