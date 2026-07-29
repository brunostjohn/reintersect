import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe } from "effect";

export const loadUserMemberDocuments = Effect.fn("meilisearch.loadUserMemberDocuments")(function* (
  userId: string,
) {
  const db = yield* PrismaService;
  const { getFileIfKey } = yield* S3Service;

  const members = yield* db.member.findMany({
    orderBy: { id: "asc" },
    where: { userId },
    select: {
      createdAt: true,
      deactivated: true,
      id: true,
      organizationId: true,
      subtitle: true,
      userId: true,
      user: {
        select: { email: true, firstName: true, image: true, lastName: true },
      },
    },
  });

  const membersWithNames = pipe(
    members,
    Array.filterMap((member) =>
      Option.all({
        firstName: Option.fromNullable(member.user.firstName).pipe(
          Option.filter((name) => name.length > 0),
        ),
        lastName: Option.fromNullable(member.user.lastName).pipe(
          Option.filter((name) => name.length > 0),
        ),
      }).pipe(Option.map((names) => ({ member, ...names }))),
    ),
  );

  return yield* Effect.forEach(membersWithNames, ({ firstName, lastName, member }) =>
    getFileIfKey({ key: member.user.image }).pipe(
      Effect.map((avatar) => ({
        id: member.id,
        userId: member.userId,
        firstName,
        lastName,
        subtitle: member.subtitle ?? undefined,
        avatar,
        orgId: member.organizationId,
        createdAt: Math.floor(member.createdAt.getTime() / 1000),
        deactivated: member.deactivated,
        name: `${firstName} ${lastName}`,
        email: member.user.email,
      })),
    ),
  );
});
