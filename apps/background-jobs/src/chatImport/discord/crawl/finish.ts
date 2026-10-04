import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect } from "effect";
import { markChannelCrawled } from "#chatImport/discord/crawl/progress";
import { completeMessagesIfDone } from "#chatImport/messagesTrack";

interface DiscordChannelRef {
  readonly importId: string;
  readonly channelId: string;
}

interface FinishDiscordChannelOptions extends DiscordChannelRef {
  readonly failed: boolean;
}

const unionHumanAuthorsSql = ({ importId, channelId }: DiscordChannelRef) => Prisma.sql`
  UPDATE "ChatImportChannel" AS c
  SET "memberSourceIds" = ARRAY(
      SELECT member_id FROM unnest(c."memberSourceIds") AS member_id
      UNION
      SELECT m."authorSourceUserId"
      FROM "ChatArchiveMessage" AS m
      JOIN "ChatImportPerson" AS p
        ON p."importId" = m."importId" AND p."sourceUserId" = m."authorSourceUserId"
      WHERE m."importId" = ${importId}
        AND m."sourceChannelId" = ${channelId}
        AND NOT m."outsideWindow"
        AND NOT p."isBot"
      ORDER BY 1
    ),
    "updatedAt" = (now() AT TIME ZONE 'UTC')
  WHERE c."importId" = ${importId} AND c."sourceChannelId" = ${channelId} AND NOT c."isPrivate"
`;

export const finishDiscordChannel = Effect.fn("chatImport.discord.finishChannel")(function* ({
  importId,
  channelId,
  failed,
}: FinishDiscordChannelOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(unionHumanAuthorsSql({ importId, channelId }));

  const counted = yield* markChannelCrawled({ importId, channelId, failed });

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.discord.channel_counted": counted,
    "chat_import.discord.channel_failed": failed,
  });
  yield* completeMessagesIfDone(importId).pipe(
    Effect.catchAll((error) =>
      Effect.logWarning("Could not complete the Discord history yet; the sweep retries it", {
        importId,
        cause: error._tag,
      }),
    ),
  );
});
