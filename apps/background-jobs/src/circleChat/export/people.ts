import type { OrgPeople } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { nameVariants } from "./pseudonymise.ts";

export const loadOrgPeople = Effect.fn("circleChat.export.loadOrgPeople")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { organizationId },
    orderBy: { id: "asc" },
    select: {
      id: true,
      user: { select: { name: true, firstName: true, lastName: true } },
      actor: { select: { id: true, displayName: true } },
    },
  });

  return {
    organizationId,
    memberIds: Array.map(members, ({ id }) => id),
    memberOfActor: new Map(
      Array.filterMap(members, ({ id, actor }) =>
        Option.map(Option.fromNullable(actor), (found) => [found.id, id] as const),
      ),
    ),
    names: Array.flatMap(members, ({ id, user, actor }) =>
      Array.map(
        nameVariants(
          Array.filterMap(
            [user.name, user.firstName, user.lastName, actor?.displayName],
            Option.fromNullable,
          ),
        ),
        (variant) => ({ memberId: id, variant }),
      ),
    ),
  } satisfies OrgPeople;
});
