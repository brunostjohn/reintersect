import type { CreateExternalPersonOptions, UpsertPersonByEmailOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { emailDomainOf, normalizePersonName, PERSON_MERGE_HOPS_MAX } from "#schema/person";
import { userDisplayName } from "#utils/userDisplayName";
import { PersonNotFound } from "./errors";

interface StoreExternalOptions extends CreateExternalPersonOptions {
  readonly email: string;
}

const externalRow = ({
  organizationId,
  name,
  email,
  domain,
  createdById,
}: StoreExternalOptions) => ({
  organizationId,
  kind: "external" as const,
  name,
  normalizedName: normalizePersonName(name),
  email,
  domain: domain ?? Option.getOrNull(emailDomainOf(email)),
  createdById,
});

const findPerson = (personId: string) =>
  PrismaService.pipe(
    Effect.flatMap((db) => db.person.findUnique({ where: { id: personId } })),
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new PersonNotFound({ personId, message: "Person not found" })),
    ),
  );

export const resolvePerson = Effect.fn("Persons.resolve")(function* (personId: string) {
  yield* Effect.annotateCurrentSpan({ "person.id": personId });

  const start = yield* findPerson(personId);
  const { person } = yield* Effect.iterate(
    { person: start, hops: 0 },
    {
      while: (state) => state.person.mergedIntoId !== null && state.hops < PERSON_MERGE_HOPS_MAX,
      body: (state) =>
        findPerson(state.person.mergedIntoId ?? state.person.id).pipe(
          Effect.map((next) => ({ person: next, hops: state.hops + 1 })),
        ),
    },
  );

  if (person.mergedIntoId !== null) {
    return yield* Effect.dieMessage("A person merge chain is longer than the hop limit");
  }

  return person;
});

export const ensureMemberPerson = Effect.fn("Persons.ensureMemberPerson")(function* (
  memberId: string,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "member.id": memberId });

  const member = yield* db.member
    .findUnique({
      where: { id: memberId },
      select: {
        organizationId: true,
        person: true,
        user: { select: { name: true, firstName: true, lastName: true, email: true } },
      },
    })
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new PersonNotFound({ memberId, message: "Member not found" })),
      ),
    );

  if (member.person !== null) return member.person;

  const name = userDisplayName(member.user);
  const identity = {
    kind: "member" as const,
    memberId,
    name,
    normalizedName: normalizePersonName(name),
  };
  const email = member.user.email.toLowerCase();
  const claimed = yield* db.person.updateMany({
    where: {
      organizationId: member.organizationId,
      email,
      kind: "external",
      memberId: null,
      mergedIntoId: null,
    },
    data: identity,
  });

  yield* db.person
    .createMany({
      data: [{ ...identity, organizationId: member.organizationId, email }],
      skipDuplicates: true,
    })
    .pipe(Effect.when(() => claimed.count === 0));

  return yield* db.person.upsert({
    where: { memberId },
    create: { ...identity, organizationId: member.organizationId },
    update: {},
  });
});

const storeExternal = Effect.fn("Persons.storeExternal")(function* (options: StoreExternalOptions) {
  const db = yield* PrismaService;

  const organizationId_email = { organizationId: options.organizationId, email: options.email };
  const existing = yield* db.person.findUnique({ where: { organizationId_email } });

  if (existing !== null) return yield* resolvePerson(existing.id);

  const member = yield* db.member.findFirst({
    where: {
      organizationId: options.organizationId,
      user: { email: { equals: options.email, mode: "insensitive" } },
    },
    select: { id: true },
  });

  if (member !== null) return yield* ensureMemberPerson(member.id);

  yield* db.person.createMany({ data: [externalRow(options)], skipDuplicates: true });

  const stored = yield* db.person.findUnique({ where: { organizationId_email } });

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.dieMessage("An upserted person disappeared before it was read"),
    onSome: ({ id }) => resolvePerson(id),
  });
});

export const upsertPersonByEmail = Effect.fn("Persons.upsertByEmail")(function* (
  options: UpsertPersonByEmailOptions,
) {
  return yield* storeExternal({
    ...options,
    email: options.email.trim().toLowerCase(),
    createdById: null,
  });
});

export const createExternalPerson = Effect.fn("Persons.createExternal")(function* (
  options: CreateExternalPersonOptions,
) {
  const db = yield* PrismaService;

  const email = Option.map(Option.fromNullable(options.email), (value) =>
    value.trim().toLowerCase(),
  );

  if (Option.isSome(email)) return yield* storeExternal({ ...options, email: email.value });

  return yield* db.person.create({
    data: {
      organizationId: options.organizationId,
      kind: "external",
      name: options.name,
      normalizedName: normalizePersonName(options.name),
      domain: options.domain ?? null,
      createdById: options.createdById,
    },
  });
});
