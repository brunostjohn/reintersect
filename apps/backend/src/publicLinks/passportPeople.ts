import type { Passport } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import { hidePassportPeople } from "@reintersect/effect/publicLinks";
import { Array, Effect, HashSet, Option } from "effect";
import { DbError } from "#errors/index";

const passportMemberIds = (passport: Passport) =>
  Array.dedupe([
    ...Array.filterMap(passport.nodes, ({ memberId }) => Option.fromNullable(memberId)),
    ...Array.map(passport.chapters.people ?? [], ({ memberId }) => memberId),
  ]);

export interface HideInactivePassportPeopleOptions {
  readonly passport: Passport;
  readonly showPeople: boolean;
  readonly organizationId: string;
  readonly salt: string;
}

export const hideInactivePassportPeople = Effect.fn("publicLinks.passport.hideInactivePeople")(
  function* ({ passport, showPeople, organizationId, salt }: HideInactivePassportPeopleOptions) {
    const db = yield* PrismaService;

    if (!showPeople) return passport;

    const active = yield* db.member
      .findMany({
        where: { id: { in: passportMemberIds(passport) }, organizationId, deactivated: false },
        select: { id: true },
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to check the people on a passport" })),
      );

    return hidePassportPeople(passport, {
      salt,
      shownMemberIds: HashSet.fromIterable(Array.map(active, ({ id }) => id)),
    });
  },
);
