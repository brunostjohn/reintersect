import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";

const DISCORD_PROVIDER_ID = "discord";

interface DiscordIdentity {
  readonly sourceUserId: string;
  readonly memberId: string;
  readonly userId: string;
}

interface MemberMatch {
  readonly personId: string;
  readonly memberId: string;
  readonly userId: string;
}

const installerIdentity = Effect.fn("chatImport.discord.installerIdentity")(function* (
  imported: ChatImportRow,
) {
  const db = yield* PrismaService;

  if (imported.source !== "oauth") return Option.none<DiscordIdentity>();

  const row = yield* db.chatImport.findUnique({
    where: { id: imported.id },
    select: {
      private: { select: { sourceUserId: true } },
      createdByMember: { select: { id: true, userId: true, deactivated: true } },
    },
  });

  return Option.all({
    sourceUserId: Option.fromNullable(row?.private?.sourceUserId),
    member: Option.filter(
      Option.fromNullable(row?.createdByMember),
      ({ deactivated }) => !deactivated,
    ),
  }).pipe(
    Option.map(
      ({ sourceUserId, member }): DiscordIdentity => ({
        sourceUserId,
        memberId: member.id,
        userId: member.userId,
      }),
    ),
  );
});

const linkedIdentities = Effect.fn("chatImport.discord.linkedIdentities")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const activeMember = { organizationId, deactivated: false };
  const accounts = yield* db.account.findMany({
    where: { providerId: DISCORD_PROVIDER_ID, user: { members: { some: activeMember } } },
    orderBy: { createdAt: "asc" },
    select: {
      accountId: true,
      user: { select: { id: true, members: { where: activeMember, select: { id: true } } } },
    },
  });

  return Array.flatMap(accounts, ({ accountId, user }) =>
    Array.map(
      user.members,
      ({ id }): DiscordIdentity => ({ sourceUserId: accountId, memberId: id, userId: user.id }),
    ),
  );
});

export const matchDiscordMembers = Effect.fn("chatImport.discord.matchMembers")(function* (
  imported: ChatImportRow,
) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const identities = Array.appendAll(
    Option.toArray(yield* installerIdentity(imported)),
    yield* linkedIdentities(imported.organizationId),
  );

  if (!Array.isNonEmptyReadonlyArray(identities)) return 0;

  const people = yield* db.chatImportPerson.findMany({
    where: {
      importId,
      sourceUserId: { in: Array.map(identities, ({ sourceUserId }) => sourceUserId) },
      matchedMemberId: null,
      actorId: null,
      isBot: false,
      isDeleted: false,
    },
    select: { id: true, sourceUserId: true },
  });
  const taken = yield* db.chatImportPerson.findMany({
    where: { importId, matchedMemberId: { in: Array.map(identities, ({ memberId }) => memberId) } },
    select: { matchedMemberId: true },
  });
  const personBySource = HashMap.fromIterable(
    Array.map(people, ({ id, sourceUserId }) => [sourceUserId, id] as const),
  );
  const takenMembers = HashSet.fromIterable(
    Array.filterMap(taken, ({ matchedMemberId }) => Option.fromNullable(matchedMemberId)),
  );
  const matches = pipe(
    identities,
    Array.filter(({ memberId }) => !HashSet.has(takenMembers, memberId)),
    Array.filterMap(({ sourceUserId, memberId, userId }) =>
      Option.map(
        HashMap.get(personBySource, sourceUserId),
        (personId): MemberMatch => ({ personId, memberId, userId }),
      ),
    ),
    Array.dedupeWith((left, right) => left.personId === right.personId),
    Array.dedupeWith((left, right) => left.memberId === right.memberId),
  );

  if (!Array.isNonEmptyReadonlyArray(matches)) return 0;

  const matched = yield* db.$executeRaw(Prisma.sql`
    UPDATE "ChatImportPerson" AS p
    SET "matchedMemberId" = v.member_id,
      "matchedUserId" = v.user_id,
      "inviteDecision" = 'existing',
      "inviteStatus" = 'alreadyMember',
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(matches, ({ personId }) => personId)}::text[],
      ${Array.map(matches, ({ memberId }) => memberId)}::text[],
      ${Array.map(matches, ({ userId }) => userId)}::text[]
    ) AS v(person_id, member_id, user_id)
    WHERE p."importId" = ${importId} AND p."id" = v.person_id
      AND p."matchedMemberId" IS NULL AND p."actorId" IS NULL
  `);

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.discord.member_matches": matched,
  });

  return matched;
});
