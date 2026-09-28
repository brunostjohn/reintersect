import type { Headers } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { SlackImportStateError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, HashMap, HashSet, Option, pipe } from "effect";
import { DbError } from "#errors/index";
import { bulkInviteMembersCore } from "#routes/member";
import { loadImportForAdmin } from "./access";

export const SLACK_INVITE_CHUNK_SIZE = 50;

const dbFailure = (message: string) => () => new DbError({ message });

export interface InviteSlackPeopleOptions {
  readonly importId: string;
  readonly personIds: ReadonlyArray<string>;
  readonly headers: Headers.Headers;
}

export const inviteSlackPeople = Effect.fn("slackImport.invitePeople")(function* ({
  importId,
  personIds,
  headers,
}: InviteSlackPeopleOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "active") {
    return yield* new SlackImportStateError({ expected: "active" });
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.selected_people": personIds.length,
  });

  const people = yield* db.slackImportPerson
    .findMany({
      where: { importId, isBot: false, isDeleted: false },
      select: {
        id: true,
        matchedMemberId: true,
        inviteDecision: true,
        inviteStatus: true,
        contact: { select: { email: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack people")));

  const selectedIds = HashSet.fromIterable(personIds);
  const isAlreadyMember = (person: (typeof people)[number]) =>
    person.matchedMemberId !== null || person.inviteStatus === "alreadyMember";
  const invitable = Array.filter(
    people,
    (person) =>
      !isAlreadyMember(person) &&
      person.inviteDecision !== "excluded" &&
      person.inviteStatus !== "invited",
  );
  const [unselected, selected] = Array.partition(invitable, (person) =>
    HashSet.has(selectedIds, person.id),
  );
  const toInvite = Array.filterMap(selected, (person) =>
    Option.fromNullable(person.contact?.email).pipe(
      Option.map((email) => ({ personId: person.id, email: email.trim().toLowerCase() })),
    ),
  );

  const outcomes = yield* Effect.forEach(
    Array.chunksOf(toInvite, SLACK_INVITE_CHUNK_SIZE),
    (chunk) =>
      bulkInviteMembersCore({
        emails: Array.map(chunk, ({ email }) => email),
        headers,
        landingPath: "/",
        recreatePendingInvitation: false,
      }),
  );

  const invitationByEmail = HashMap.fromIterable(
    Array.flatMap(outcomes, ({ invitations }) =>
      Array.map(invitations, ({ email, id }) => [email, id] as const),
    ),
  );
  const failureByEmail = HashMap.fromIterable(
    Array.flatMap(outcomes, ({ failures }) =>
      Array.map(failures, ({ email, reason }) => [email, reason] as const),
    ),
  );
  const [failed, invited] = Array.partitionMap(toInvite, ({ personId, email }) =>
    Option.match(HashMap.get(invitationByEmail, email), {
      onNone: () =>
        Either.left({
          personId,
          reason: Option.getOrElse(
            HashMap.get(failureByEmail, email),
            () => "Failed to create invitation",
          ),
        }),
      onSome: (invitationId) => Either.right({ personId, invitationId }),
    }),
  );

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* Effect.forEach(
          invited,
          ({ personId, invitationId }) =>
            db.slackImportPerson.update({
              where: { id: personId },
              data: {
                inviteDecision: "invite",
                inviteStatus: "invited",
                invitationId,
                invitedAt: now,
              },
            }),
          { discard: true },
        );

        yield* db.slackImportPerson.updateMany({
          where: { id: { in: Array.map(failed, ({ personId }) => personId) } },
          data: { inviteDecision: "invite", inviteStatus: "failed" },
        });

        yield* db.slackImportPerson.updateMany({
          where: {
            id: { in: Array.map(unselected, ({ id }) => id) },
            inviteDecision: { notIn: ["excluded", "existing"] },
          },
          data: { inviteDecision: "skip" },
        });

        const invitedCount = yield* db.slackImportPerson.count({
          where: { importId, inviteStatus: "invited" },
        });

        yield* db.slackImport.update({
          where: { id: importId },
          data: { peopleConfirmedAt: now, invitedCount },
        });

        yield* db.slackImport.updateMany({
          where: { id: importId, wizardStep: "people" },
          data: { wizardStep: "announce" },
        });
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record the Slack invitations")));

  const alreadyMembers = pipe(people, Array.filter(isAlreadyMember), Array.length);

  yield* analytics.sessionFromAuth(paid).capture("slack_import_people_invited", {
    import_id: importId,
    invited: invited.length,
    matched_existing: alreadyMembers,
    failed: failed.length,
  });

  return { invited: invited.length, alreadyMembers, failures: failed };
});
