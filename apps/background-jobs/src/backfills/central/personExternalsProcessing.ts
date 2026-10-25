import type { JsonObject, ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  linkExternalPersonByEmail,
  linkPersonByEmail,
  Persons,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Match, Option, Schema } from "effect";
import { linkActorPersons } from "#people/actorPersons";
import { workspaceFilter } from "./mediaDiscovery";

export const PERSON_EXTERNALS_PER_STEP = 100;

export const PERSON_EXTERNAL_PHASES = ["guests", "contacts", "actors"] as const;

const PersonExternalsCheckpointSchema = Schema.Struct({
  phase: Schema.Int.pipe(Schema.between(0, PERSON_EXTERNAL_PHASES.length - 1)),
  after: Schema.NullOr(Schema.String),
  linked: Schema.Int.pipe(Schema.nonNegative()),
});

type PersonExternalsCheckpoint = typeof PersonExternalsCheckpointSchema.Type;

const UNSTARTED: PersonExternalsCheckpoint = { phase: 0, after: null, linked: 0 };

interface PhasePageOptions {
  readonly organizationId: string;
  readonly cutoff: Date;
  readonly after: string | null;
}

interface PhaseStep {
  readonly ids: ReadonlyArray<string>;
  readonly linked: number;
}

const afterId = (after: string | null) => (after === null ? undefined : { gt: after });

const counted = (results: ReadonlyArray<Option.Option<{ readonly count: number }>>) =>
  Array.filter(results, (result) => Option.exists(result, ({ count }) => count > 0)).length;

const linkGuests = Effect.fn("backfills.personExternals.guests")(function* ({
  organizationId,
  cutoff,
  after,
}: PhasePageOptions) {
  const db = yield* PrismaService;

  const guests = yield* db.callParticipant.findMany({
    where: {
      kind: "guest",
      personId: null,
      guestEmail: { not: null },
      createdAt: { lte: cutoff },
      call: { organizationId },
      id: afterId(after),
    },
    select: { id: true, guestName: true, guestEmail: true },
    orderBy: { id: "asc" },
    take: PERSON_EXTERNALS_PER_STEP,
  });
  const results = yield* Effect.forEach(guests, ({ id, guestName, guestEmail }) =>
    Option.match(Option.fromNullable(guestEmail), {
      onNone: () => Effect.succeedNone,
      onSome: (email) =>
        linkExternalPersonByEmail({ organizationId, email, name: guestName ?? email }).pipe(
          Effect.flatMap((person) =>
            Effect.transposeMapOption(person, (found) =>
              db.callParticipant.updateMany({
                where: { id, personId: null },
                data: { personId: found.id },
              }),
            ),
          ),
        ),
    }),
  );

  return { ids: Array.map(guests, ({ id }) => id), linked: counted(results) } satisfies PhaseStep;
});

const invitedKey = (teamId: string | null, email: string) => `${teamId}:${email.toLowerCase()}`;

const linkContacts = Effect.fn("backfills.personExternals.contacts")(function* ({
  organizationId,
  cutoff,
  after,
}: PhasePageOptions) {
  const db = yield* PrismaService;

  const contacts = yield* db.callCounterpartContact.findMany({
    where: { organizationId, personId: null, createdAt: { lte: cutoff }, id: afterId(after) },
    select: { id: true, teamId: true, email: true, name: true },
    orderBy: { id: "asc" },
    take: PERSON_EXTERNALS_PER_STEP,
  });
  const sentInvites = yield* db.callInvite.findMany({
    where: {
      email: { in: Array.map(contacts, ({ email }) => email), mode: "insensitive" },
      sentAt: { not: null },
      call: { organizationId },
    },
    select: { email: true, call: { select: { teamId: true } } },
  });
  const invited = HashSet.fromIterable(
    Array.map(sentInvites, ({ email, call }) => invitedKey(call.teamId, email)),
  );
  const results = yield* Effect.forEach(contacts, ({ id, teamId, email, name }) =>
    Effect.if(HashSet.has(invited, invitedKey(teamId, email)), {
      onTrue: () => linkPersonByEmail({ organizationId, email, name }),
      onFalse: () => linkExternalPersonByEmail({ organizationId, email, name }),
    }).pipe(
      Effect.flatMap((person) =>
        Effect.transposeMapOption(person, (found) =>
          db.callCounterpartContact.updateMany({
            where: { id, personId: null },
            data: { personId: found.id },
          }),
        ),
      ),
    ),
  );

  return { ids: Array.map(contacts, ({ id }) => id), linked: counted(results) } satisfies PhaseStep;
});

const linkActors = Effect.fn("backfills.personExternals.actors")(function* ({
  organizationId,
  cutoff,
  after,
}: PhasePageOptions) {
  const db = yield* PrismaService;

  const actors = yield* db.actor.findMany({
    where: {
      personId: null,
      createdAt: { lte: cutoff },
      id: afterId(after),
      OR: [
        { kind: "imported", chatImportPerson: { import: { organizationId } } },
        {
          kind: "external",
          sourcePeer: {
            connection: { peers: { some: { kind: "reintersect", organizationId } } },
          },
        },
      ],
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: PERSON_EXTERNALS_PER_STEP,
  });
  const ids = Array.map(actors, ({ id }) => id);

  return { ids, linked: yield* linkActorPersons(ids) } satisfies PhaseStep;
});

const runPhase = (phase: number, options: PhasePageOptions) =>
  Match.value(PERSON_EXTERNAL_PHASES[phase] ?? "actors").pipe(
    Match.when("guests", () => linkGuests(options)),
    Match.when("contacts", () => linkContacts(options)),
    Match.when("actors", () => linkActors(options)),
    Match.exhaustive,
  );

const decodeCheckpoint = (checkpoint: JsonObject | null) =>
  Schema.decodeUnknown(Schema.NullOr(PersonExternalsCheckpointSchema))(checkpoint).pipe(
    Effect.map((decoded) => decoded ?? UNSTARTED),
  );

interface PersonExternalsOutcomeOptions {
  readonly checkpoint: PersonExternalsCheckpoint;
  readonly step: PhaseStep;
}

export const personExternalsOutcome = ({ checkpoint, step }: PersonExternalsOutcomeOptions) => {
  const linked = checkpoint.linked + step.linked;
  const lastPhase = checkpoint.phase === PERSON_EXTERNAL_PHASES.length - 1;

  if (step.ids.length === PERSON_EXTERNALS_PER_STEP) {
    return {
      status: "pending",
      checkpoint: {
        phase: checkpoint.phase,
        after: Option.getOrNull(Array.last(step.ids)),
        linked,
      },
    } as const;
  }

  if (!lastPhase) {
    return {
      status: "pending",
      checkpoint: { phase: checkpoint.phase + 1, after: null, linked },
    } as const;
  }

  if (linked === 0) return { status: "skipped", reason: "already_complete" } as const;

  return { status: "succeeded", metrics: { linked } } as const;
};

export const processWorkspacePersonExternals = Effect.fn("backfills.personExternals.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;
    const persons = yield* Effect.serviceOption(Persons);

    yield* Effect.annotateCurrentSpan("organizationId", request.target.id);

    if (Option.isNone(persons))
      return { status: "skipped", reason: "persons_unavailable" } as const;

    const checkpoint = yield* decodeCheckpoint(request.checkpoint);
    const workspace = yield* db.organization
      .findFirst({
        where: { AND: [{ id: request.target.id }, { id: workspaceFilter(request.scope) }] },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(workspace)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const step = yield* runPhase(checkpoint.phase, {
      organizationId: workspace.value.id,
      cutoff: request.cutoff,
      after: checkpoint.after,
    });

    return personExternalsOutcome({ checkpoint, step });
  },
);
