import type { SnapshotPerson, UnknownAuthor } from "@reintersect/slack-export";
import type { SlackImportInviteDecision, SlackImportInviteStatus } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashMap, Match, Option, Order, pipe } from "effect";
import { SLACK_SNAPSHOT_WRITE_CONCURRENCY, SLACKBOT_USER_ID } from "#slackImport/constants";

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

const personProfile = (person: SnapshotPerson) => ({
  displayName: person.displayName,
  realName: person.realName,
  title: person.title,
  avatarUrl: person.avatarUrl,
  isBot: person.isBot,
  isDeleted: person.isDeleted,
  isGuest: person.isGuest,
  isAdmin: person.isAdmin,
  isPlaceholder: false,
  tz: person.tz,
});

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

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.person_count": unique.length,
    "slack_import.people_confirmed": peopleConfirmedAt !== null,
  });
  yield* Effect.forEach(
    unique,
    (person) =>
      Effect.gen(function* () {
        const classification = classifyPerson({ person, matches });
        const { id: personId } = yield* db.slackImportPerson.upsert({
          where: { importId_slackUserId: { importId, slackUserId: person.slackUserId } },
          create: {
            importId,
            slackUserId: person.slackUserId,
            ...personProfile(person),
            ...classification,
          },
          update: {
            ...personProfile(person),
            ...(peopleConfirmedAt === null
              ? classification
              : {
                  matchedUserId: classification.matchedUserId,
                  matchedMemberId: classification.matchedMemberId,
                }),
          },
          select: { id: true },
        });

        yield* db.slackImportPersonContact.upsert({
          where: { personId },
          create: { personId, email: person.email },
          update: { email: person.email ?? undefined },
        });
      }),
    { concurrency: SLACK_SNAPSHOT_WRITE_CONCURRENCY, discard: true },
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
