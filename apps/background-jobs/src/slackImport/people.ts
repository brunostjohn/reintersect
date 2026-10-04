import type { SnapshotPerson, UnknownAuthor } from "@reintersect/slack-export";
import type { SlackImportInviteDecision, SlackImportInviteStatus } from "#slackImport/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, HashMap, Match, Option, Order, pipe } from "effect";
import { SLACKBOT_USER_ID } from "#slackImport/constants";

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
  readonly inviteDecision: SlackImportInviteDecision;
  readonly inviteStatus: SlackImportInviteStatus;
  readonly matchedUserId: string | null;
  readonly matchedMemberId: string | null;
  readonly invitationId: string | null;
}

interface LoadPeopleMatchesOptions {
  readonly organizationId: string;
  readonly emails: ReadonlyArray<string>;
}

const loadPeopleMatches = Effect.fn("slackImport.loadPeopleMatches")(function* ({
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
      ({ isBot, isDeleted, slackUserId }) => isBot || isDeleted || slackUserId === SLACKBOT_USER_ID,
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
  INSERT INTO "SlackImportPerson" AS p (
    "id", "importId", "slackUserId", "slackTeamId", "displayName", "realName", "title",
    "avatarUrl", "isBot", "isDeleted", "isGuest", "isAdmin", "isPlaceholder", "tz",
    "inviteDecision", "inviteStatus", "matchedUserId", "matchedMemberId", "invitationId",
    "createdAt", "updatedAt"
  )
  SELECT v.id, ${importId}::text, v.slack_user_id, v.slack_team_id, v.display_name, v.real_name,
    v.title, v.avatar_url, v.is_bot, v.is_deleted, v.is_guest, v.is_admin, false, v.tz,
    v.invite_decision::"SlackImportInviteDecision", v.invite_status::"SlackImportInviteStatus",
    v.matched_user_id, v.matched_member_id, v.invitation_id, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(people, () => createId())}::text[],
    ${Array.map(people, ({ person }) => person.slackUserId)}::text[],
    ${Array.map(people, ({ person }) => person.teamId)}::text[],
    ${Array.map(people, ({ person }) => person.displayName)}::text[],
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
    id, slack_user_id, slack_team_id, display_name, real_name, title, avatar_url, is_bot,
    is_deleted, is_guest, is_admin, tz, invite_decision, invite_status, matched_user_id,
    matched_member_id, invitation_id
  )
  ON CONFLICT ("importId", "slackUserId") DO UPDATE SET
    "slackTeamId" = COALESCE(EXCLUDED."slackTeamId", p."slackTeamId"),
    "displayName" = EXCLUDED."displayName",
    "realName" = EXCLUDED."realName",
    "title" = EXCLUDED."title",
    "avatarUrl" = EXCLUDED."avatarUrl",
    "isBot" = EXCLUDED."isBot",
    "isDeleted" = EXCLUDED."isDeleted",
    "isGuest" = EXCLUDED."isGuest",
    "isAdmin" = EXCLUDED."isAdmin",
    "isPlaceholder" = false,
    "tz" = EXCLUDED."tz",
    "matchedUserId" = EXCLUDED."matchedUserId",
    "matchedMemberId" = EXCLUDED."matchedMemberId",
    "inviteDecision" = CASE
      WHEN ${reclassify}::boolean THEN EXCLUDED."inviteDecision"
      ELSE p."inviteDecision"
    END,
    "inviteStatus" = CASE
      WHEN ${reclassify}::boolean THEN EXCLUDED."inviteStatus"
      ELSE p."inviteStatus"
    END,
    "invitationId" = CASE
      WHEN ${reclassify}::boolean THEN EXCLUDED."invitationId"
      ELSE p."invitationId"
    END,
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

const contactUpsertSql = ({ importId, people }: PeopleChunkOptions) => Prisma.sql`
  INSERT INTO "SlackImportPersonContact" AS contact ("personId", "email", "createdAt", "updatedAt")
  SELECT p."id", v.email, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM unnest(
    ${Array.map(people, ({ person }) => person.slackUserId)}::text[],
    ${Array.map(people, ({ person }) => person.email)}::text[]
  ) AS v(slack_user_id, email), "SlackImportPerson" AS p
  WHERE p."importId" = ${importId} AND p."slackUserId" = v.slack_user_id
  ON CONFLICT ("personId") DO UPDATE SET
    "email" = COALESCE(EXCLUDED."email", contact."email"),
    "updatedAt" = (now() AT TIME ZONE 'UTC')
`;

interface UpsertSnapshotPeopleOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly people: ReadonlyArray<SnapshotPerson>;
}

export const upsertSnapshotPeople = Effect.fn("slackImport.upsertSnapshotPeople")(function* ({
  importId,
  organizationId,
  people,
}: UpsertSnapshotPeopleOptions) {
  const db = yield* PrismaService;

  const unique = pipe(
    Array.dedupeWith(people, (left, right) => left.slackUserId === right.slackUserId),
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
  const { peopleConfirmedAt } = yield* db.slackImport.findUniqueOrThrow({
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

export const ensurePlaceholderPeople = Effect.fn("slackImport.ensurePlaceholderPeople")(function* ({
  importId,
  people,
}: EnsurePlaceholderPeopleOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupeWith(people, (left, right) => left.slackUserId === right.slackUserId);
  const slackUserIds = Array.map(unique, ({ slackUserId }) => slackUserId);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.placeholder_candidates": unique.length,
  });

  if (!Array.isNonEmptyReadonlyArray(unique)) return new Map<string, string>();

  const created = yield* db.slackImportPerson.createMany({
    data: Array.map(unique, (person) => ({
      importId,
      slackUserId: person.slackUserId,
      slackTeamId: person.teamId,
      displayName: person.displayName || person.realName || person.slackUserId,
      realName: person.realName,
      avatarUrl: person.avatarUrl,
      isBot: person.isBot,
      isPlaceholder: true,
      inviteDecision: person.isBot ? ("excluded" as const) : ("skip" as const),
      inviteStatus: "notInvited" as const,
    })),
    skipDuplicates: true,
  });
  const rows = yield* db.slackImportPerson.findMany({
    where: { importId, slackUserId: { in: slackUserIds } },
    select: { id: true, slackUserId: true },
  });

  yield* Effect.annotateCurrentSpan({ "slack_import.placeholders_created": created.count });

  return new Map(Array.map(rows, ({ id, slackUserId }) => [slackUserId, id] as const));
});
