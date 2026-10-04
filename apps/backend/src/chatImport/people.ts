import type { Headers } from "@effect/platform";
import type { ChatImportMemberMatch } from "#chatImport/memberMatches";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, HashMap, HashSet, Option, pipe } from "effect";
import {
  claimChatImportMemberMatches,
  resolveChatImportMemberMatches,
} from "#chatImport/memberMatches";
import { dismissChatImportSuggestions, suggestionReviewCounts } from "#chatImport/suggestions";
import { DbError } from "#errors/index";
import { bulkInviteMembersCore } from "#routes/member";
import { loadImportForAdmin } from "./access";

export const CHAT_IMPORT_INVITE_CHUNK_SIZE = 50;

const dbFailure = (message: string) => () => new DbError({ message });

export interface InviteChatImportPeopleOptions {
  readonly importId: string;
  readonly personIds: ReadonlyArray<string>;
  readonly memberMatches: ReadonlyArray<ChatImportMemberMatch>;
  readonly dismissedSuggestionPersonIds: ReadonlyArray<string>;
  readonly headers: Headers.Headers;
}

export const inviteChatImportPeople = Effect.fn("chatImport.invitePeople")(function* ({
  importId,
  personIds,
  memberMatches,
  dismissedSuggestionPersonIds,
  headers,
}: InviteChatImportPeopleOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.selected_people": personIds.length,
    "chat_import.member_matches": memberMatches.length,
    "chat_import.dismissed_suggestions": dismissedSuggestionPersonIds.length,
  });

  const matched = yield* resolveChatImportMemberMatches({
    importId,
    organizationId: chatImport.organizationId,
    matches: memberMatches,
  });
  const dismissed = yield* dismissChatImportSuggestions({
    importId,
    personIds: dismissedSuggestionPersonIds,
  });

  yield* claimChatImportMemberMatches(importId, matched);

  const people = yield* db.chatImportPerson
    .findMany({
      where: { importId, isBot: false, isDeleted: false },
      select: {
        id: true,
        matchedMemberId: true,
        suggestedMemberId: true,
        inviteDecision: true,
        inviteStatus: true,
        contact: { select: { email: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the imported people")));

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

  const now = new Date(yield* Clock.currentTimeMillis);
  const pendingInvitations = yield* db.invitation
    .findMany({
      where: {
        organizationId: chatImport.organizationId,
        email: { in: Array.map(toInvite, ({ email }) => email) },
        status: "pending",
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the pending invitations")));
  const pendingByEmail = HashMap.fromIterable(
    Array.map(pendingInvitations, ({ email, id }) => [email, id] as const),
  );

  const outcomes = yield* Effect.forEach(
    Array.chunksOf(
      Array.filter(toInvite, ({ email }) => !HashMap.has(pendingByEmail, email)),
      CHAT_IMPORT_INVITE_CHUNK_SIZE,
    ),
    (chunk) =>
      bulkInviteMembersCore({
        emails: Array.map(chunk, ({ email }) => email),
        headers,
        landingPath: "/",
        recreatePendingInvitation: false,
      }),
  );

  const invitationByEmail = HashMap.union(
    pendingByEmail,
    HashMap.fromIterable(
      Array.flatMap(outcomes, ({ invitations }) =>
        Array.map(invitations, ({ email, id }) => [email, id] as const),
      ),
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

  const matchedIds = Array.map(matched, ({ personId }) => personId);

  yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.chatImportPerson
          .updateMany({
            where: { importId, id: { in: matchedIds } },
            data: { inviteDecision: "existing" },
          })
          .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(matchedIds)));

        yield* db.$executeRaw(Prisma.sql`
          UPDATE "ChatImportPerson" AS p
          SET "inviteDecision" = 'invite',
            "inviteStatus" = 'invited',
            "invitationId" = v.invitation_id,
            "invitedAt" = ${now}::timestamp(3),
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          FROM unnest(
            ${Array.map(invited, ({ personId }) => personId)}::text[],
            ${Array.map(invited, ({ invitationId }) => invitationId)}::text[]
          ) AS v(person_id, invitation_id)
          WHERE p."importId" = ${importId} AND p."id" = v.person_id
        `);

        yield* db.chatImportPerson.updateMany({
          where: { id: { in: Array.map(failed, ({ personId }) => personId) } },
          data: { inviteDecision: "invite", inviteStatus: "failed" },
        });

        yield* db.chatImportPerson.updateMany({
          where: {
            id: { in: Array.map(unselected, ({ id }) => id) },
            inviteDecision: { notIn: ["excluded", "existing"] },
          },
          data: { inviteDecision: "skip" },
        });

        const invitedCount = yield* db.chatImportPerson.count({
          where: { importId, inviteStatus: "invited" },
        });

        yield* db.chatImport.update({
          where: { id: importId },
          data: { peopleConfirmedAt: now, invitedCount },
        });

        yield* db.chatImport.updateMany({
          where: { id: importId, wizardStep: "people" },
          data: { wizardStep: "announce" },
        });
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record the import invitations")));

  const alreadyMembers = pipe(people, Array.filter(isAlreadyMember), Array.length);

  yield* analytics.sessionFromAuth(paid).capture("import_people_invited", {
    import_id: importId,
    provider: chatImport.provider,
    invited: invited.length,
    matched_existing: alreadyMembers,
    matched_by_admin: matched.length,
    ...suggestionReviewCounts({ matched, dismissed, people }),
    failed: failed.length,
  });

  return { invited: invited.length, alreadyMembers, failures: failed };
});
