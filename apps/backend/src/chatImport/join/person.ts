import type { Prisma } from "@reintersect/database/generatedClient";
import type { DiscordJoin } from "./lookup";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  DiscordJoinLinkOffError,
  DiscordJoinNoDiscordAccountError,
  DiscordJoinNotOnListError,
} from "#chatImport/discord/errors";
import { DbError } from "#errors/index";
import { discordJoinAdminName, isDiscordJoinOpen } from "./lookup";

const DISCORD_PROVIDER_ID = "discord";

const dbFailure = (message: string) => () => new DbError({ message });

const findDiscordAccountId = Effect.fn("chatImport.join.findDiscordAccount")(function* (
  userId: string,
) {
  const db = yield* PrismaService;

  return yield* db.account
    .findFirst({
      where: { userId, providerId: DISCORD_PROVIDER_ID },
      orderBy: { createdAt: "asc" },
      select: { accountId: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the Discord account")),
      Effect.map((account) =>
        Option.map(Option.fromNullable(account), ({ accountId }) => accountId),
      ),
    );
});

interface FindDiscordPersonOptions {
  readonly importId: string;
  readonly sourceUserId: string;
  readonly userId: string;
  readonly where: Prisma.ChatImportPersonWhereInput;
}

const findDiscordPerson = Effect.fn("chatImport.join.findPerson")(function* ({
  importId,
  sourceUserId,
  userId,
  where,
}: FindDiscordPersonOptions) {
  const db = yield* PrismaService;

  return yield* db.chatImportPerson
    .findFirst({
      where: {
        ...where,
        importId,
        sourceUserId,
        isBot: false,
        isDeleted: false,
        OR: [{ matchedUserId: null }, { matchedUserId: userId }],
      },
      select: { id: true, sourceUserId: true, displayName: true, avatarUrl: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the imported person")),
      Effect.map(Option.fromNullable),
    );
});

interface ResolveDiscordJoinPersonOptions {
  readonly join: DiscordJoin;
  readonly userId: string;
}

export const resolveDiscordJoinPerson = Effect.fn("chatImport.join.resolvePerson")(function* ({
  join,
  userId,
}: ResolveDiscordJoinPersonOptions) {
  if (!isDiscordJoinOpen(join)) return yield* new DiscordJoinLinkOffError();

  const accountId = yield* findDiscordAccountId(userId);

  if (Option.isNone(accountId)) return yield* new DiscordJoinNoDiscordAccountError();

  const person = yield* findDiscordPerson({
    importId: join.id,
    sourceUserId: accountId.value,
    userId,
    where: { inviteDecision: "invite" },
  });

  return yield* Option.match(person, {
    onNone: () =>
      Effect.fail(new DiscordJoinNotOnListError({ adminName: discordJoinAdminName(join) })),
    onSome: Effect.succeed,
  });
});

export const resolveMemberDiscordPerson = Effect.fn("chatImport.join.resolveMemberPerson")(
  function* ({ join, userId }: ResolveDiscordJoinPersonOptions) {
    const accountId = yield* findDiscordAccountId(userId);

    if (Option.isNone(accountId)) return yield* new DiscordJoinNoDiscordAccountError();

    return yield* findDiscordPerson({
      importId: join.id,
      sourceUserId: accountId.value,
      userId,
      where: { matchedMemberId: null },
    });
  },
);

interface DiscordPersonCirclesOptions {
  readonly importId: string;
  readonly sourceUserId: string;
}

export const discordPersonCircles = Effect.fn("chatImport.join.personCircles")(function* ({
  importId,
  sourceUserId,
}: DiscordPersonCirclesOptions) {
  const db = yield* PrismaService;

  const groups = yield* db.chatImportGroup
    .findMany({
      where: {
        importId,
        confirmed: true,
        OR: [
          { isGeneral: true },
          {
            channels: {
              some: { memberSourceIds: { has: sourceUserId }, decision: { not: "skip" } },
            },
          },
        ],
      },
      orderBy: { position: "asc" },
      select: {
        name: true,
        emoji: true,
        teamId: true,
        team: { select: { name: true, emoji: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the imported circles")));

  return Array.map(groups, ({ name, emoji, teamId, team }) => ({
    name: team?.name ?? name,
    emoji: team?.emoji ?? emoji,
    teamId: Option.fromNullable(teamId),
  }));
});

interface DiscordAuthoredMessagesOptions {
  readonly importId: string;
  readonly personId: string;
}

export const discordAuthoredMessages = Effect.fn("chatImport.join.authoredMessages")(function* ({
  importId,
  personId,
}: DiscordAuthoredMessagesOptions) {
  const db = yield* PrismaService;

  return yield* db.chatArchiveMessage
    .count({ where: { importId, authorId: personId } })
    .pipe(Effect.mapError(dbFailure("Failed to count the imported messages")));
});
