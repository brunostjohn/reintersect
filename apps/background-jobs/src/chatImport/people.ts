import type { SnapshotPerson, UnknownAuthor } from "@reintersect/chat-import";
import type { ChatImportInviteDecision, ChatImportInviteStatus } from "#chatImport/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, HashMap, Match, Option, Order, pipe } from "effect";
import { SLACKBOT_USER_ID } from "#chatImport/constants";

const PERSON_UPSERT_CHUNK = 2000;

interface MatchedUser {
  readonly userId: string;
  readonly memberId: Option.Option<string>;
}

interface PeopleMatches {
  readonly users: HashMap.HashMap<string, MatchedUser>;
  readonly invitations: HashMap.HashMap<string, string>;
}

interface PersonClassification {
  readonly inviteDecision: ChatImportInviteDecision;
  readonly inviteStatus: ChatImportInviteStatus;
  readonly matchedUserId: string | null;
  readonly matchedMemberId: string | null;
  readonly invitationId: string | null;
}

interface LoadPeopleMatchesOptions {
  readonly organizationId: string;
  readonly emails: ReadonlyArray<string>;
}

const loadPeopleMatches = Effect.fn("chatImport.loadPeopleMatches")(function* ({
  organizationId,
  emails,
}: LoadPeopleMatchesOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const users = yield* db.user.findMany({
    where: {
      OR: [
        { normalizedEmail: { in: [...emails] } },
        { email: { in: [...emails], mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      email: true,
      normalizedEmail: true,
      members: {
        where: { organizationId, deactivated: false },
        select: { id: true },
        take: 1,
      },
    },
  });
  const invitations = yield* db.invitation.findMany({
    where: {
      organizationId,
      status: "pending",
      expiresAt: { gt: new Date(now) },
      email: { in: [...emails], mode: "insensitive" },
    },
    select: { id: true, email: true },
    orderBy: { createdAt: "asc" },
  });
  const userEntries = Array.flatMap(users, (user) => {
    const matched: MatchedUser = {
      userId: user.id,
      memberId: Option.map(Array.head(user.members), ({ id }) => id),
    };

    return pipe(
      [user.email, user.normalizedEmail ?? user.email],
      Array.map((email) => [email.toLowerCase(), matched] as const),
    );
  });

  return {
    users: HashMap.fromIterable(
      Array.sort(
        userEntries,
        Order.mapInput(Order.boolean, ([, matched]: (typeof userEntries)[number]) =>
          Option.isSome(matched.memberId),
        ),
      ),
    ),
    invitations: HashMap.fromIterable(
      Array.map(invitations, ({ id, email }) => [email.toLowerCase(), id] as const),
    ),
  } satisfies PeopleMatches;
});

interface ClassifyPersonOptions {
  readonly person: SnapshotPerson;
  readonly matches: PeopleMatches;
}

const classifyPerson = ({ person, matches }: ClassifyPersonOptions): PersonClassification => {
  const email = Option.fromNullable(person.email);
  const user = Option.flatMap(email, (address) => HashMap.get(matches.users, address));
  const memberId = Option.flatMap(user, (matched) => matched.memberId);
  const invitationId = Option.flatMap(email, (address) =>
    HashMap.get(matches.invitations, address),
  );
  const matchedUserId = Option.getOrNull(Option.map(user, ({ userId }) => userId));

  return Match.value(person).pipe(
    Match.when(
      ({ isBot, isDeleted, sourceUserId }) =>
        isBot || isDeleted || sourceUserId === SLACKBOT_USER_ID,
      (): PersonClassification => ({
        inviteDecision: "excluded",
        inviteStatus: "notInvited",
        matchedUserId: null,
        matchedMemberId: null,
        invitationId: null,
      }),
    ),
    Match.when(
      () => Option.isSome(memberId),
      (): PersonClassification => ({
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
        matchedUserId,
        matchedMemberId: Option.getOrNull(memberId),
        invitationId: null,
      }),
    ),
    Match.orElse(
      ({ isGuest }): PersonClassification => ({
        inviteDecision: isGuest || Option.isNone(email) ? "skip" : "invite",
        inviteStatus: Option.isSome(invitationId) ? "invited" : "notInvited",
        matchedUserId,
        matchedMemberId: null,
        invitationId: Option.getOrNull(invitationId),
      }),
    ),
  );
};

interface ClassifiedPerson {
  readonly person: SnapshotPerson;
  readonly classification: PersonClassification;
}

interface PeopleChunkOptions {
  readonly importId: string;
  readonly people: ReadonlyArray<ClassifiedPerson>;
}

interface PersonUpsertSqlOptions extends PeopleChunkOptions {
  readonly reclassify: boolean;
}

const personUpsertSql = ({ importId, people, reclassify }: PersonUpsertSqlOptions) => Prisma.sql`
  INSERT INTO "ChatImportPerson" AS p (
    "id", "importId", "sourceUserId", "sourceWorkspaceId", "displayName", "username", "realName",
    "title", "avatarUrl", "isBot", "isDeleted", "isGuest", "isAdmin", "isPlaceholder", "tz",
    "inviteDecision", "inviteStatus", "matchedUserId", "matchedMemberId", "invitationId",
    "createdAt", "updatedAt"
  )
  SELECT v.id, ${importId}::text, v.source_user_id, v.source_workspace_id, v.display_name,
    v.username, v.real_name, v.title, v.avatar_url, v.is_bot, v.is_deleted, v.is_guest, v.is_admin,
    false, v.tz, v.invite_decision::"ChatImportInviteDecision",
    v.invite_status::"ChatImportInviteStatus", v.matched_user_id, v.matched_member_id,
    v.invitation_id, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(people, () => createId())}::text[],
    ${Array.map(people, ({ person }) => person.sourceUserId)}::text[],
    ${Array.map(people, ({ person }) => person.teamId)}::text[],
    ${Array.map(people, ({ person }) => person.displayName)}::text[],
    ${Array.map(people, ({ person }) => person.username)}::text[],
    ${Array.map(people, ({ person }) => person.realName)}::text[],
    ${Array.map(people, ({ person }) => person.title)}::text[],
    ${Array.map(people, ({ person }) => person.avatarUrl)}::text[],
    ${Array.map(people, ({ person }) => person.isBot)}::boolean[],
    ${Array.map(people, ({ person }) => person.isDeleted)}::boolean[],
    ${Array.map(people, ({ person }) => person.isGuest)}::boolean[],
    ${Array.map(people, ({ person }) => person.isAdmin)}::boolean[],
    ${Array.map(people, ({ person }) => person.tz)}::text[],
    ${Array.map(people, ({ classification }) => classification.inviteDecision)}::text[],
    ${Array.map(people, ({ classification }) => classification.inviteStatus)}::text[],
    ${Array.map(people, ({ classification }) => classification.matchedUserId)}::text[],
    ${Array.map(people, ({ classification }) => classification.matchedMemberId)}::text[],
    ${Array.map(people, ({ classification }) => classification.invitationId)}::text[]
  ) AS v(
    id, source_user_id, source_workspace_id, display_name, username, real_name, title,
    avatar_url, is_bot, is_deleted, is_guest, is_admin, tz, invite_decision, invite_status,
    matched_user_id, matched_member_id, invitation_id
  )
  ON CONFLICT ("importId", "sourceUserId") DO UPDATE SET
    "sourceWorkspaceId" = COALESCE(EXCLUDED."sourceWorkspaceId", p."sourceWorkspaceId"),
    "displayName" = EXCLUDED."displayName",
    "username" = EXCLUDED."username",
    "realName" = EXCLUDED."realName",
    "title" = EXCLUDED."title",
    "avatarUrl" = EXCLUDED."avatarUrl",
    "isBot" = EXCLUDED."isBot",
    "isDeleted" = EXCLUDED."isDeleted",
    "isGuest" = EXCLUDED."isGuest",
    "isAdmin" = EXCLUDED."isAdmin",
    "isPlaceholder" = false,
    "tz" = EXCLUDED."tz",
    "matchedUserId" = CASE
      WHEN p."matchedMemberId" IS NULL THEN EXCLUDED."matchedUserId"
      ELSE p."matchedUserId"
    END,
    "matchedMemberId" = COALESCE(p."matchedMemberId", EXCLUDED."matchedMemberId"),
    "inviteDecision" = CASE
      WHEN ${reclassify}::boolean AND p."matchedMemberId" IS NULL THEN EXCLUDED."inviteDecision"
      ELSE p."inviteDecision"
    END,
    "inviteStatus" = CASE
      WHEN ${reclassify}::boolean AND p."matchedMemberId" IS NULL THEN EXCLUDED."inviteStatus"
      ELSE p."inviteStatus"
    END,
    "invitationId" = CASE
      WHEN ${reclassify}::boolean AND p."matchedMemberId" IS NULL THEN EXCLUDED."invitationId"
      ELSE p."invitationId"
    END,
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

const contactUpsertSql = ({ importId, people }: PeopleChunkOptions) => Prisma.sql`
  INSERT INTO "ChatImportPersonContact" AS contact ("personId", "email", "createdAt", "updatedAt")
  SELECT p."id", v.email, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(people, ({ person }) => person.sourceUserId)}::text[],
    ${Array.map(people, ({ person }) => person.email)}::text[]
  ) AS v(source_user_id, email), "ChatImportPerson" AS p
  WHERE p."importId" = ${importId} AND p."sourceUserId" = v.source_user_id
  ON CONFLICT ("personId") DO UPDATE SET
    "email" = COALESCE(EXCLUDED."email", contact."email"),
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

interface UpsertSnapshotPeopleOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly people: ReadonlyArray<SnapshotPerson>;
}

export const upsertSnapshotPeople = Effect.fn("chatImport.upsertSnapshotPeople")(function* ({
  importId,
  organizationId,
  people,
}: UpsertSnapshotPeopleOptions) {
  const db = yield* PrismaService;

  const unique = pipe(
    Array.dedupeWith(people, (left, right) => left.sourceUserId === right.sourceUserId),
    Array.map(
      (person): SnapshotPerson => ({
        ...person,
        email: pipe(
          Option.fromNullable(person.email),
          Option.map((email) => email.trim().toLowerCase()),
          Option.filter((email) => email.length > 0),
          Option.getOrNull,
        ),
      }),
    ),
  );
  const emails = Array.dedupe(Array.filterMap(unique, ({ email }) => Option.fromNullable(email)));
  const matches = yield* loadPeopleMatches({ organizationId, emails });
  const { peopleConfirmedAt } = yield* db.chatImport.findUniqueOrThrow({
    where: { id: importId },
    select: { peopleConfirmedAt: true },
  });
  const chunks = Array.chunksOf(
    Array.map(unique, (person) => ({
      person,
      classification: classifyPerson({ person, matches }),
    })),
    PERSON_UPSERT_CHUNK,
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.person_count": unique.length,
    "slack_import.person_chunks": chunks.length,
    "slack_import.people_confirmed": peopleConfirmedAt !== null,
  });
  yield* Effect.forEach(
    chunks,
    (chunk) =>
      db
        .$executeRaw(
          personUpsertSql({ importId, people: chunk, reclassify: peopleConfirmedAt === null }),
        )
        .pipe(Effect.andThen(db.$executeRaw(contactUpsertSql({ importId, people: chunk })))),
    { discard: true },
  );

  return unique.length;
});

interface EnsurePlaceholderPeopleOptions {
  readonly importId: string;
  readonly people: ReadonlyArray<UnknownAuthor>;
}

export const ensurePlaceholderPeople = Effect.fn("chatImport.ensurePlaceholderPeople")(function* ({
  importId,
  people,
}: EnsurePlaceholderPeopleOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupeWith(
    people,
    (left, right) => left.sourceUserId === right.sourceUserId,
  );
  const sourceUserIds = Array.map(unique, ({ sourceUserId }) => sourceUserId);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.placeholder_candidates": unique.length,
  });

  if (!Array.isNonEmptyReadonlyArray(unique)) return new Map<string, string>();

  const created = yield* db.chatImportPerson.createMany({
    data: Array.map(unique, (person) => ({
      importId,
      sourceUserId: person.sourceUserId,
      sourceWorkspaceId: person.teamId,
      displayName: person.displayName || person.realName || person.sourceUserId,
      username: person.username,
      realName: person.realName,
      avatarUrl: person.avatarUrl,
      isBot: person.isBot,
      isPlaceholder: true,
      inviteDecision: person.isBot ? ("excluded" as const) : ("skip" as const),
      inviteStatus: "notInvited" as const,
    })),
    skipDuplicates: true,
  });
  const rows = yield* db.chatImportPerson.findMany({
    where: { importId, sourceUserId: { in: sourceUserIds } },
    select: { id: true, sourceUserId: true },
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.placeholders_created": created.count });

  return new Map(Array.map(rows, ({ id, sourceUserId }) => [sourceUserId, id] as const));
});
