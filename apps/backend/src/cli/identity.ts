import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export const loadCliIdentity = Effect.fn("cli.loadIdentity")(function* (memberId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      user: { select: { name: true, email: true } },
      organization: { select: { id: true, name: true } },
    },
  });

  return Option.map(Option.fromNullable(member), ({ id, user, organization }) => ({
    member: { id, name: user.name, email: user.email },
    workspace: { id: organization.id, name: organization.name },
  }));
});
