import type { User } from "@reintersect/database/generatedClient";
import type { CircleMember } from "./types";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, String } from "effect";

const firstWord = (name: string | null) =>
  pipe(
    Option.fromNullable(name),
    Option.map(String.trim),
    Option.flatMap((trimmed) => Array.head(trimmed.split(/\s+/))),
  );

export const circleFirstName = ({ firstName, name }: Pick<User, "firstName" | "name">) =>
  pipe(
    Option.fromNullable(firstName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.orElse(() => firstWord(name)),
    Option.filter(String.isNonEmpty),
  );

export const circleLastName = ({ lastName, name }: Pick<User, "lastName" | "name">) =>
  pipe(
    Option.fromNullable(lastName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.orElse(() =>
      pipe(
        Option.fromNullable(name),
        Option.map((full) => Array.join(Array.drop(String.trim(full).split(/\s+/), 1), " ")),
      ),
    ),
    Option.filter(String.isNonEmpty),
  );

export const loadCircleMembers = Effect.fn("calls.live.loadCircleMembers")(function* (
  teamId: string,
) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({ where: { id: teamId }, select: { orgId: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(team)) return Array.empty<CircleMember>();

  const rows = yield* db.member.findMany({
    where: { organizationId: team.value.orgId, deactivated: false },
    select: {
      id: true,
      user: { select: { firstName: true, lastName: true, name: true } },
      teamMember: { where: { teamId, disabled: false }, select: { id: true } },
    },
    orderBy: { id: "asc" },
  });

  return Array.filterMap(rows, ({ id, user, teamMember }) =>
    Option.map(
      circleFirstName(user),
      (firstName): CircleMember => ({
        memberId: id,
        firstName,
        lastName: Option.getOrUndefined(circleLastName(user)),
        name: userDisplayName(user),
        inCircle: Array.isNonEmptyReadonlyArray(teamMember),
      }),
    ),
  );
});
