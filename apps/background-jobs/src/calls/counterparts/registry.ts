import type { Prisma } from "@reintersect/database";
import type { CallCounterparts, CounterpartRef, PlannedContact, PlannedCounterpart } from "./types";
import { PrismaService } from "@reintersect/database";
import { linkExternalPersonByEmail, linkPersonByEmail } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { normalizedEmail, planCounterparts } from "./plan";

export const COUNTERPART_CALL_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  startedAt: true,
  createdAt: true,
  summary: true,
  organization: { select: { emailDomain: true } },
  participants: {
    where: { kind: "guest", firstJoinedAt: { not: null } },
    orderBy: [{ firstJoinedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      guestName: true,
      guestEmail: true,
      invite: { select: { email: true, sentAt: true } },
    },
  },
} satisfies Prisma.CallSelect;

const COUNTERPART_ROW_SELECT = {
  id: true,
  name: true,
  normalizedName: true,
  domain: true,
} satisfies Prisma.CallCounterpartSelect;

type CounterpartRow = Prisma.CallCounterpartGetPayload<{ select: typeof COUNTERPART_ROW_SELECT }>;

export const NO_COUNTERPARTS: CallCounterparts = {
  all: [],
  byParticipant: HashMap.empty(),
  internalParticipantIds: HashSet.empty(),
  primary: Option.none(),
};

interface RegistryScope {
  readonly callAt: Date;
  readonly organizationId: string;
  readonly teamId: string;
}

interface ResolveCounterpartOptions {
  readonly planned: PlannedCounterpart;
  readonly scope: RegistryScope;
}

const findCounterpart = Effect.fn("calls.counterparts.find")(function* ({
  planned,
  scope,
}: ResolveCounterpartOptions) {
  const db = yield* PrismaService;

  const byName = () =>
    db.callCounterpart
      .findUnique({
        where: {
          teamId_normalizedName: { teamId: scope.teamId, normalizedName: planned.normalizedName },
        },
        select: COUNTERPART_ROW_SELECT,
      })
      .pipe(Effect.map(Option.fromNullable));
  const byDomain = () =>
    Option.match(Option.fromNullable(planned.domain), {
      onNone: () => Effect.succeed(Option.none<CounterpartRow>()),
      onSome: (domain) =>
        db.callCounterpart
          .findFirst({
            where: { teamId: scope.teamId, domain },
            orderBy: [{ lastCallAt: "desc" }, { id: "asc" }],
            select: COUNTERPART_ROW_SELECT,
          })
          .pipe(Effect.map(Option.fromNullable)),
    });
  const preferred = yield* planned.named ? byName() : byDomain();

  if (Option.isSome(preferred)) return preferred;

  return yield* planned.named ? byDomain() : byName();
});

const resolveCounterpart = Effect.fn("calls.counterparts.resolve")(function* ({
  planned,
  scope,
}: ResolveCounterpartOptions) {
  const db = yield* PrismaService;

  const found = yield* findCounterpart({ planned, scope });
  const row = yield* Option.match(found, {
    onSome: Effect.succeed,
    onNone: () =>
      db.callCounterpart.upsert({
        where: {
          teamId_normalizedName: { teamId: scope.teamId, normalizedName: planned.normalizedName },
        },
        create: {
          organizationId: scope.organizationId,
          teamId: scope.teamId,
          name: planned.name,
          normalizedName: planned.normalizedName,
          domain: planned.domain,
          firstCallAt: scope.callAt,
          lastCallAt: scope.callAt,
        },
        update: {},
        select: COUNTERPART_ROW_SELECT,
      }),
  });

  yield* db.callCounterpart
    .update({ where: { id: row.id }, data: { domain: planned.domain } })
    .pipe(Effect.when(() => row.domain === null && planned.domain !== null));

  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalizedName,
  } satisfies CounterpartRef;
});

interface UpsertContactOptions {
  readonly contact: PlannedContact;
  readonly counterpartId: Option.Option<string>;
  readonly invited: boolean;
  readonly scope: RegistryScope;
}

const upsertContact = Effect.fn("calls.counterparts.contact")(function* ({
  contact,
  counterpartId,
  invited,
  scope,
}: UpsertContactOptions) {
  const db = yield* PrismaService;

  const key = { teamId: scope.teamId, email: contact.email };
  const assigned = Option.match(counterpartId, {
    onNone: () => ({}),
    onSome: (id) => ({ counterpartId: id }),
  });

  yield* db.callCounterpartContact.upsert({
    where: { teamId_email: key },
    create: {
      ...key,
      counterpartId: Option.getOrNull(counterpartId),
      organizationId: scope.organizationId,
      name: contact.name,
      lastCallAt: scope.callAt,
    },
    update: {},
    select: { id: true },
  });
  yield* db.callCounterpartContact.updateMany({
    where: { ...key, lastCallAt: { lte: scope.callAt } },
    data: { ...assigned, name: contact.name, lastCallAt: scope.callAt },
  });
  yield* db.callCounterpartContact
    .updateMany({ where: { ...key, counterpartId: null }, data: assigned })
    .pipe(Effect.when(() => Option.isSome(counterpartId)));
  const link = { organizationId: scope.organizationId, email: contact.email, name: contact.name };

  yield* Effect.if(invited, {
    onTrue: () => linkPersonByEmail(link),
    onFalse: () => linkExternalPersonByEmail(link),
  }).pipe(
    Effect.flatMap((person) =>
      Effect.transposeMapOption(person, ({ id }) =>
        db.callCounterpartContact.updateMany({
          where: { ...key, personId: null },
          data: { personId: id },
        }),
      ),
    ),
    logAndIgnoreFailure({
      label: "Couldn't link a call counterpart contact to a person",
      context: { teamId: scope.teamId },
    }),
  );
});

interface CountedCallsOptions {
  readonly emails: ReadonlyArray<string>;
  readonly names: ReadonlyArray<string>;
  readonly teamId: string;
}

export const countedCallsWhere = ({ emails, names, teamId }: CountedCallsOptions) =>
  ({
    teamId,
    summaryAt: { not: null },
    OR: [
      ...Array.map(names, (name) => ({ summary: { path: ["counterpart", "name"], equals: name } })),
      ...(emails.length === 0
        ? []
        : [
            {
              participants: {
                some: {
                  kind: "guest" as const,
                  firstJoinedAt: { not: null },
                  OR: [
                    { guestEmail: { in: [...emails] } },
                    { invite: { email: { in: [...emails] } } },
                  ],
                },
              },
            },
          ]),
    ],
  }) satisfies Prisma.CallWhereInput;

interface RecountCounterpartOptions {
  readonly counterpart: CounterpartRef;
  readonly rawNames: ReadonlyArray<string>;
  readonly scope: RegistryScope;
}

const recountCounterpart = Effect.fn("calls.counterparts.recount")(function* ({
  counterpart,
  rawNames,
  scope,
}: RecountCounterpartOptions) {
  const db = yield* PrismaService;

  const contacts = yield* db.callCounterpartContact.findMany({
    where: { teamId: scope.teamId, counterpartId: counterpart.id },
    select: { email: true },
  });
  const counted = yield* db.call.aggregate({
    where: countedCallsWhere({
      emails: Array.map(contacts, ({ email }) => email),
      names: Array.dedupe([counterpart.name, ...rawNames]),
      teamId: scope.teamId,
    }),
    _count: { _all: true },
    _min: { startedAt: true },
    _max: { startedAt: true },
  });

  yield* db.callCounterpart.update({
    where: { id: counterpart.id },
    data: {
      callCount: counted._count._all,
      firstCallAt: counted._min.startedAt ?? scope.callAt,
      lastCallAt: counted._max.startedAt ?? scope.callAt,
    },
  });
});

export const upsertCallCounterparts = Effect.fn("calls.counterparts.upsert")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({ where: { id: callId }, select: COUNTERPART_CALL_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return NO_COUNTERPARTS;

  const call = found.value;
  const { teamId } = call;

  if (teamId === null) return NO_COUNTERPARTS;

  const plan = planCounterparts({
    guests: Array.map(call.participants, (participant) => ({
      email: participant.invite?.email ?? participant.guestEmail,
      name: participant.guestName,
      participantId: participant.id,
    })),
    ownDomain: call.organization.emailDomain,
    summaryName: call.summary?.counterpart?.name ?? null,
  });

  if (plan.counterparts.length === 0 && plan.contacts.length === 0) {
    return { ...NO_COUNTERPARTS, internalParticipantIds: plan.internalParticipantIds };
  }

  const scope: RegistryScope = {
    callAt: call.startedAt ?? call.createdAt,
    organizationId: call.organizationId,
    teamId,
  };
  const resolved = yield* Effect.forEach(
    plan.counterparts,
    (planned) =>
      resolveCounterpart({ planned, scope }).pipe(Effect.map((ref) => ({ planned, ref }))),
    { concurrency: 1 },
  );
  const byKey = HashMap.fromIterable(
    Array.map(resolved, ({ planned, ref }) => [planned.normalizedName, ref] as const),
  );
  const counterpartOf = (key: Option.Option<string>) =>
    Option.flatMap(key, (value) => HashMap.get(byKey, value));
  const all = pipe(
    resolved,
    Array.map(({ ref }) => ref),
    Array.dedupeWith((left, right) => left.id === right.id),
  );
  const fromSummary = Array.findFirst(resolved, ({ planned }) => planned.named);
  const invitedEmails = HashSet.fromIterable(
    Array.filterMap(call.participants, ({ invite }) =>
      pipe(
        Option.fromNullable(invite),
        Option.filter(({ sentAt }) => sentAt !== null),
        Option.map(({ email }) => normalizedEmail(email)),
      ),
    ),
  );

  yield* Effect.forEach(
    plan.contacts,
    (contact) =>
      upsertContact({
        contact,
        counterpartId: Option.map(counterpartOf(contact.counterpartKey), ({ id }) => id),
        invited: HashSet.has(invitedEmails, contact.email),
        scope,
      }),
    { concurrency: 1, discard: true },
  );
  yield* Effect.forEach(
    all,
    (counterpart) =>
      recountCounterpart({
        counterpart,
        rawNames: pipe(
          fromSummary,
          Option.filter(({ ref }) => ref.id === counterpart.id),
          Option.map(({ planned }) => planned.name),
          Option.toArray,
        ),
        scope,
      }),
    { concurrency: 1, discard: true },
  );

  return {
    all,
    byParticipant: HashMap.fromIterable(
      Array.filterMap(plan.contacts, (contact) =>
        Option.map(
          counterpartOf(contact.counterpartKey),
          (ref) => [contact.participantId, ref] as const,
        ),
      ),
    ),
    internalParticipantIds: plan.internalParticipantIds,
    primary: counterpartOf(plan.primaryKey),
  } satisfies CallCounterparts;
});
