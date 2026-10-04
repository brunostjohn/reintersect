import type { Headers } from "@effect/platform";
import type { ChatImportMemberMatch } from "#chatImport/memberMatches";
import type { DiscordEmailInvite } from "./emailInvites";
import { PrismaService } from "@reintersect/database";
import { type ChatImportInviteStatus, Prisma } from "@reintersect/database/generatedClient";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, HashMap, HashSet, Option } from "effect";
import {
  claimChatImportMemberMatches,
  resolveChatImportMemberMatches,
} from "#chatImport/memberMatches";
import { dismissChatImportSuggestions, suggestionReviewCounts } from "#chatImport/suggestions";
import { DbError } from "#errors/index";
import { loadDiscordImportForAdmin } from "./access";
import { sendDiscordEmailInvites } from "./emailInvites";
import { discordJoinUrl, ensureDiscordJoinToken } from "./joinLink";

const dbFailure = (message: string) => () => new DbError({ message });

const PROTECTED_DECISIONS = ["excluded", "existing"] as const;

interface MembershipFacts {
  readonly matchedMemberId: string | null;
  readonly inviteStatus: ChatImportInviteStatus;
}

const isAlreadyMember = ({ matchedMemberId, inviteStatus }: MembershipFacts) =>
  matchedMemberId !== null || inviteStatus === "alreadyMember" || inviteStatus === "joined";

export interface ConfirmDiscordPeopleOptions {
  readonly importId: string;
  readonly allowPersonIds: ReadonlyArray<string>;
  readonly emails: ReadonlyArray<DiscordEmailInvite>;
  readonly memberMatches: ReadonlyArray<ChatImportMemberMatch>;
  readonly dismissedSuggestionPersonIds: ReadonlyArray<string>;
  readonly headers: Headers.Headers;
}

export const confirmDiscordPeople = Effect.fn("chatImport.discord.confirmPeople")(function* ({
  importId,
  allowPersonIds,
  emails,
  memberMatches,
  dismissedSuggestionPersonIds,
  headers,
}: ConfirmDiscordPeopleOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadDiscordImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.selected_people": allowPersonIds.length,
    "slack_import.typed_emails": emails.length,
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

  const matchedIds = Array.map(matched, ({ personId }) => personId);
  const matchedIdSet = HashSet.fromIterable(matchedIds);
  const [candidates, alreadyMembers] = Array.partition(
    people,
    (person) => isAlreadyMember(person) || HashSet.has(matchedIdSet, person.id),
  );
  const eligible = Array.filter(candidates, ({ inviteDecision }) => inviteDecision !== "excluded");
  const eligibleIds = HashSet.fromIterable(Array.map(eligible, ({ id }) => id));
  const emailByPerson = HashMap.fromIterable(
    Array.filterMap(emails, ({ personId, email }) =>
      Option.liftPredicate(
        [personId, email.trim().toLowerCase()] as const,
        ([id, address]) => HashSet.has(eligibleIds, id) && address.length > 0,
      ),
    ),
  );
  const allowedIds = HashSet.union(
    HashSet.fromIterable(allowPersonIds),
    HashSet.fromIterable(HashMap.keys(emailByPerson)),
  );
  const [skipped, allowed] = Array.partition(eligible, ({ id }) => HashSet.has(allowedIds, id));
  const toEmail = Array.filterMap(allowed, (person) =>
    HashMap.get(emailByPerson, person.id).pipe(
      Option.filter(
        (email) => !(person.inviteStatus === "invited" && person.contact?.email === email),
      ),
      Option.map((email) => ({ personId: person.id, email })),
    ),
  );

  const { invited, failed } = yield* sendDiscordEmailInvites({
    organizationId: chatImport.organizationId,
    invites: toEmail,
    headers,
  });

  const now = new Date(yield* Clock.currentTimeMillis);
  const nextStep = chatImport.source === "oauth" ? "announce" : "extras";

  const token = yield* db
    .$transaction(
      Effect.gen(function* () {
        yield* db.chatImportPerson.updateMany({
          where: { importId, id: { in: matchedIds } },
          data: { inviteDecision: "existing" },
        });

        yield* db.chatImportPerson.updateMany({
          where: {
            importId,
            id: { in: Array.map(allowed, ({ id }) => id) },
            inviteDecision: { notIn: [...PROTECTED_DECISIONS] },
          },
          data: { inviteDecision: "invite" },
        });

        yield* db.$executeRaw(Prisma.sql`
          UPDATE "ChatImportPerson" AS p
          SET "inviteStatus" = 'invited',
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
          where: { importId, id: { in: Array.map(failed, ({ personId }) => personId) } },
          data: { inviteStatus: "failed" },
        });

        yield* db.chatImportPerson.updateMany({
          where: {
            importId,
            id: {
              in: Array.filterMap(skipped, ({ id, inviteStatus }) =>
                Option.liftPredicate(id, () => inviteStatus !== "invited"),
              ),
            },
            inviteDecision: { notIn: [...PROTECTED_DECISIONS] },
          },
          data: { inviteDecision: "skip" },
        });

        const joinToken = yield* ensureDiscordJoinToken(importId);
        const invitedCount = yield* db.chatImportPerson.count({
          where: { importId, inviteStatus: "invited" },
        });

        yield* db.chatImport.update({
          where: { id: importId },
          data: { peopleConfirmedAt: now, invitedCount },
        });

        yield* db.chatImport.updateMany({
          where: { id: importId, wizardStep: "people" },
          data: { wizardStep: nextStep },
        });

        return joinToken;
      }),
    )
    .pipe(Effect.mapError(dbFailure("Failed to record who can join")));

  yield* analytics.sessionFromAuth(paid).capture("import_people_invited", {
    import_id: importId,
    provider: chatImport.provider,
    invited: allowed.length,
    matched_existing: alreadyMembers.length,
    matched_by_admin: matched.length,
    ...suggestionReviewCounts({ matched, dismissed, people }),
    failed: failed.length,
  });

  return {
    allowed: allowed.length,
    invited: invited.length,
    alreadyMembers: alreadyMembers.length,
    failures: failed,
    joinUrl: discordJoinUrl(token),
  };
});

export interface AllowDiscordPeopleOptions {
  readonly importId: string;
  readonly personIds: ReadonlyArray<string>;
}

export const allowDiscordPeople = Effect.fn("chatImport.discord.allowPeople")(function* ({
  importId,
  personIds,
}: AllowDiscordPeopleOptions) {
  const db = yield* PrismaService;

  const { chatImport } = yield* loadDiscordImportForAdmin(importId);

  if (chatImport.status !== "active" && chatImport.status !== "completed") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  const { count } = yield* db.chatImportPerson
    .updateMany({
      where: {
        importId,
        id: { in: [...personIds] },
        isBot: false,
        isDeleted: false,
        matchedMemberId: null,
        inviteDecision: { notIn: [...PROTECTED_DECISIONS] },
      },
      data: { inviteDecision: "invite" },
    })
    .pipe(Effect.mapError(dbFailure("Failed to let more people join")));
  const token = yield* ensureDiscordJoinToken(importId).pipe(
    Effect.mapError(dbFailure("Failed to load the join link")),
  );

  return { allowed: count, joinUrl: discordJoinUrl(token) };
});
