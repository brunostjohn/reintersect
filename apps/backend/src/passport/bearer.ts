import type { PassportBearerRecord, PassportSubject } from "./types";
import { activeSessionMemberWhere, PrismaService, teamAccessibleBy } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, Order, pipe, String } from "effect";
import { passportAvatar } from "./people";

interface FirstNameSource {
  readonly firstName: string | null;
}

const firstNameOf = (user: FirstNameSource, name: string) =>
  pipe(
    Option.fromNullable(user.firstName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => Array.headNonEmpty(String.split(name, " "))),
  );

export const passportBearer = Effect.fn("passport.bearer")(function* (subject: PassportSubject) {
  const db = yield* PrismaService;

  const [member, circles] = yield* Effect.all(
    [
      db.member.findFirst({
        where: activeSessionMemberWhere(subject),
        select: {
          createdAt: true,
          user: {
            select: {
              name: true,
              firstName: true,
              lastName: true,
              image: true,
              imageTransformedAt: true,
            },
          },
          organization: { select: { name: true, logo: true, imageTransformedAt: true } },
        },
      }),
      db.team.findMany({
        where: teamAccessibleBy(subject),
        select: {
          id: true,
          teamMembers: {
            where: { memberId: subject.memberId, disabled: false },
            select: { createdAt: true },
          },
        },
      }),
    ],
    { concurrency: 2 },
  );

  yield* Effect.annotateCurrentSpan("passport.bearer.circles", circles.length);

  return Option.map(Option.fromNullable(member), ({ createdAt, user, organization }) => {
    const name = userDisplayName(user);

    return {
      bearer: {
        memberId: subject.memberId,
        name,
        firstName: firstNameOf(user, name),
        avatar: passportAvatar(user),
        joinedAt: createdAt.getTime(),
        workspace: {
          name: organization.name,
          logo: passportAvatar({
            image: organization.logo,
            imageTransformedAt: organization.imageTransformedAt,
          }),
        },
      },
      circleIds: Array.map(circles, ({ id }) => id),
      circleJoinedAt: pipe(
        circles,
        Array.flatMap(({ teamMembers }) =>
          Array.map(teamMembers, (seat) => seat.createdAt.getTime()),
        ),
        Array.sort(Order.number),
      ),
    } satisfies PassportBearerRecord;
  });
});
