import type { OrgPeople, PersonName } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { nameVariants } from "./pseudonymise.ts";

const MERGE_HOPS_MAX = 8;

export interface OrgPerson {
  readonly id: string;
  readonly memberId: string | null;
  readonly name: string;
  readonly mergedIntoId: string | null;
}

export const personOwners = (persons: ReadonlyArray<OrgPerson>) => {
  const byId = new Map(Array.map(persons, (person) => [person.id, person] as const));
  const rootOf = (person: OrgPerson, hops: number): OrgPerson =>
    pipe(
      Option.fromNullable(person.mergedIntoId),
      Option.filter(() => hops < MERGE_HOPS_MAX),
      Option.flatMapNullable((id) => byId.get(id)),
      Option.match({ onNone: () => person, onSome: (next) => rootOf(next, hops + 1) }),
    );

  return new Map(
    Array.map(persons, (person) => {
      const root = rootOf(person, 0);

      return [person.id, root.memberId ?? root.id] as const;
    }),
  );
};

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
  const persons = yield* db.person.findMany({
    where: { organizationId },
    orderBy: { id: "asc" },
    select: { id: true, memberId: true, name: true, mergedIntoId: true },
  });
  const memberIds = Array.map(members, ({ id }) => id);
  const owners = personOwners(persons);
  const memberNames = Array.flatMap(members, ({ id, user, actor }) =>
    Array.map(
      nameVariants(
        Array.filterMap(
          [user.name, user.firstName, user.lastName, actor?.displayName],
          Option.fromNullable,
        ),
      ),
      (variant): PersonName => ({ ownerId: id, variant }),
    ),
  );
  const personNames = Array.flatMap(persons, ({ id, name }) =>
    Array.map(
      nameVariants([name]),
      (variant): PersonName => ({ ownerId: owners.get(id) ?? id, variant }),
    ),
  );

  return {
    organizationId,
    ownerIds: Array.dedupe([...memberIds, ...owners.values()]),
    ownerOf: new Map([
      ...Array.filterMap(members, ({ id, actor }) =>
        Option.map(Option.fromNullable(actor), (found) => [found.id, id] as const),
      ),
      ...owners,
    ]),
    names: [...memberNames, ...personNames],
  } satisfies OrgPeople;
});
