import type { ChatImportStatus } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, String } from "effect";
import { DiscordJoinNotFoundError } from "#chatImport/discord/errors";
import { DbError } from "#errors/index";

const OPEN_IMPORT_STATUSES: ReadonlyArray<ChatImportStatus> = ["active", "completed"];

export const loadDiscordJoin = Effect.fn("chatImport.join.load")(function* (token: string) {
  const db = yield* PrismaService;

  const row = yield* db.chatImport
    .findUnique({
      where: { joinToken: token },
      select: {
        id: true,
        provider: true,
        status: true,
        organizationId: true,
        joinLinkDisabledAt: true,
        sourceWorkspaceName: true,
        sourceWorkspaceIconUrl: true,
        organization: { select: { name: true, slug: true, logo: true } },
        createdByMember: {
          select: {
            user: {
              select: { name: true, firstName: true, lastName: true, image: true },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the join link" })));

  return yield* Option.fromNullable(row).pipe(
    Option.filter(({ provider }) => provider === "discord"),
    Option.match({
      onNone: () => Effect.fail(new DiscordJoinNotFoundError()),
      onSome: Effect.succeed,
    }),
  );
});

export type DiscordJoin = Effect.Effect.Success<ReturnType<typeof loadDiscordJoin>>;

export const isDiscordJoinOpen = ({ status, joinLinkDisabledAt }: DiscordJoin) =>
  joinLinkDisabledAt === null && Array.contains(OPEN_IMPORT_STATUSES, status);

export const discordJoinAdminName = ({ createdByMember }: DiscordJoin) =>
  userDisplayName(createdByMember?.user);

export const storedImageUrl = Effect.fn("chatImport.join.storedImageUrl")(function* (
  image: string | null | undefined,
) {
  const s3 = yield* S3Service;

  return yield* Option.match(Option.filter(Option.fromNullable(image), String.isNonEmpty), {
    onNone: () => Effect.succeedNone,
    onSome: (stored) =>
      Effect.if(URL.canParse(stored), {
        onTrue: () => Effect.succeedSome(stored),
        onFalse: () =>
          s3.getFile({ key: stored, cdn: "apollo" }).pipe(
            Effect.asSome,
            Effect.catchTag("S3Error", () => Effect.succeedNone),
          ),
      }),
  });
});
