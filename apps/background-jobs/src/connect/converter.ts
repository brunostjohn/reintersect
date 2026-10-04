import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const loadConverter = Effect.fn("connect.conversion.loadConverter")(function* (
  organizationId: string | null,
) {
  const db = yield* PrismaService;

  if (organizationId === null) return Option.none();

  const owner = yield* db.member.findFirst({
    where: { organizationId, role: "owner", deactivated: false },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      userId: true,
      organizationId: true,
      user: { select: { name: true, firstName: true, lastName: true } },
    },
  });

  return Option.fromNullable(owner);
});
