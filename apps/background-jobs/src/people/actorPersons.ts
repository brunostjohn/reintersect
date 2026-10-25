import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { linkPersonByEmail } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Match, Option, pipe, String } from "effect";
import { externalActorEmails } from "#calls/externalEmails";

const ACTOR_PERSON_SELECT = {
  id: true,
  kind: true,
  displayName: true,
  externalUserId: true,
  private: { select: { externalEmail: true } },
  sourcePeer: {
    select: {
      kind: true,
      organizationId: true,
      connection: {
        select: { peers: { where: { kind: "reintersect" }, select: { organizationId: true } } },
      },
    },
  },
  chatImportPerson: {
    select: {
      displayName: true,
      import: { select: { organizationId: true } },
      contact: { select: { email: true } },
    },
  },
} satisfies Prisma.ActorSelect;

export type ActorPersonRow = Prisma.ActorGetPayload<{ select: typeof ACTOR_PERSON_SELECT }>;

const actorOrganization = (actor: ActorPersonRow) =>
  Match.value(actor.kind).pipe(
    Match.when("imported", () =>
      Option.fromNullable(actor.chatImportPerson?.import.organizationId),
    ),
    Match.orElse(() =>
      pipe(
        actor.sourcePeer?.connection.peers ?? [],
        Array.filterMap(({ organizationId }) => Option.fromNullable(organizationId)),
        Array.filter((id) => id !== actor.sourcePeer?.organizationId),
        Array.dedupe,
        Option.liftPredicate((ids: ReadonlyArray<string>) => ids.length === 1),
        Option.flatMap(Array.head),
      ),
    ),
  );

const importedEmail = (actor: ActorPersonRow) =>
  pipe(
    Option.fromNullable(actor.chatImportPerson?.contact?.email),
    Option.map((email) => email.trim().toLowerCase()),
    Option.filter(String.isNonEmpty),
  );

export interface ActorPersonTarget {
  readonly actorId: string;
  readonly organizationId: string;
  readonly email: string;
  readonly name: string;
}

export interface ActorPersonTargetsOptions {
  readonly actors: ReadonlyArray<ActorPersonRow>;
  readonly externalEmails: HashMap.HashMap<string, string>;
}

const actorPersonTargets = ({ actors, externalEmails }: ActorPersonTargetsOptions) =>
  Array.filterMap(actors, (actor) =>
    Option.map(
      Option.all({
        organizationId: actorOrganization(actor),
        email:
          actor.kind === "imported" ? importedEmail(actor) : HashMap.get(externalEmails, actor.id),
      }),
      ({ organizationId, email }): ActorPersonTarget => ({
        actorId: actor.id,
        organizationId,
        email,
        name: actor.displayName ?? actor.chatImportPerson?.displayName ?? email,
      }),
    ),
  );

export const linkActorPersons = Effect.fn("people.linkActorPersons")(function* (
  actorIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(actorIds)) return 0;

  const actors = yield* db.actor.findMany({
    where: { id: { in: [...actorIds] }, personId: null, kind: { in: ["external", "imported"] } },
    select: ACTOR_PERSON_SELECT,
  });
  const externalEmails = yield* externalActorEmails(
    Array.filter(actors, ({ kind }) => kind === "external"),
  );
  const linked = yield* Effect.forEach(
    actorPersonTargets({ actors, externalEmails }),
    ({ actorId, ...person }) =>
      linkPersonByEmail(person).pipe(
        Effect.flatMap((found) =>
          Effect.transposeMapOption(found, ({ id }) =>
            db.actor.updateMany({
              where: { id: actorId, personId: null },
              data: { personId: id },
            }),
          ),
        ),
        Effect.map((updated) => Option.exists(updated, ({ count }) => count > 0)),
      ),
    { concurrency: 4 },
  );
  const linkedCount = Array.filter(linked, (done) => done).length;

  yield* Effect.annotateCurrentSpan({
    "people.actors": actors.length,
    "people.linked": linkedCount,
  });

  return linkedCount;
});
