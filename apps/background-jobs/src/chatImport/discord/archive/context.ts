import type { DceRole, DiscordConvertContext } from "@reintersect/discord-export";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";

interface LoadArchiveConvertContextOptions {
  readonly imported: ChatImportRow;
  readonly roles: ReadonlyArray<DceRole>;
}

export const loadArchiveConvertContext = Effect.fn("chatImport.discord.loadArchiveContext")(
  function* ({ imported, roles }: LoadArchiveConvertContextOptions) {
    const db = yield* PrismaService;

    const importId = imported.id;
    const people = yield* db.chatImportPerson.findMany({
      where: { importId },
      select: { id: true, sourceUserId: true, displayName: true, matchedMemberId: true },
    });
    const channels = yield* db.chatImportChannel.findMany({
      where: { importId },
      select: { sourceChannelId: true, name: true, group: { select: { teamId: true } } },
    });
    const customEmoji = yield* db.customEmoji.findMany({
      where: {
        organizationId: imported.organizationId,
        deletedAt: null,
        activeName: { not: null },
      },
      select: { id: true, activeName: true },
    });
    const convert: DiscordConvertContext = {
      people: new Map(
        Array.map(people, (person) => [
          person.sourceUserId,
          person.matchedMemberId === null
            ? { displayName: person.displayName }
            : { displayName: person.displayName, memberId: person.matchedMemberId },
        ]),
      ),
      channels: new Map(
        Array.map(channels, (channel) => [
          channel.sourceChannelId,
          channel.group?.teamId
            ? { name: channel.name, teamId: channel.group.teamId }
            : { name: channel.name },
        ]),
      ),
      customEmoji: new Map(
        Array.filterMap(customEmoji, ({ id, activeName }) =>
          Option.map(Option.fromNullable(activeName), (name) => [name, { id, name }] as const),
        ),
      ),
      roles: new Map(Array.map(roles, ({ id, name }) => [id, name] as const)),
    };

    return {
      convert,
      authorIds: new Map(Array.map(people, ({ id, sourceUserId }) => [sourceUserId, id] as const)),
    };
  },
);
