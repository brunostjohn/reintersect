import type { ChatImportChannelKind } from "@reintersect/database/generatedClient";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError, GenericError } from "@reintersect/effect/errors";
import { AnalyticsService, Discord, discordMessageUrl } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { loadDiscordImportForAdmin } from "./access";
import { isDiscordBotImport } from "./bot";
import { DiscordAnnounceChannelGoneError, DiscordAnnounceMissingAccessError } from "./errors";
import { discordJoinUrl } from "./joinLink";

export const DISCORD_ANNOUNCEMENT_MAX_LENGTH = 2000;

const ANNOUNCE_CHANNEL_KINDS: ReadonlyArray<ChatImportChannelKind> = ["text", "announcement"];

const dbFailure = (message: string) => () => new DbError({ message });

const requireValue = <A>(value: A | null, expected: string) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Effect.fail(new ChatImportStateError({ expected })),
    onSome: Effect.succeed,
  });

export interface AnnounceDiscordImportOptions {
  readonly importId: string;
  readonly channelId: string;
  readonly text: string;
}

export const announceDiscordImport = Effect.fn("chatImport.discord.announce")(function* ({
  importId,
  channelId,
  text,
}: AnnounceDiscordImportOptions) {
  const db = yield* PrismaService;
  const discord = yield* Discord;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadDiscordImportForAdmin(importId);

  if (chatImport.status !== "active" || !isDiscordBotImport(chatImport)) {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (chatImport.announcedAt !== null) {
    return { messageUrl: Option.fromNullable(chatImport.announcementPermalink) };
  }

  const guildId = yield* requireValue(chatImport.sourceWorkspaceId, "connected");
  const joinToken = yield* requireValue(chatImport.joinToken, "people");
  const content = text.trim();

  if (content.length === 0 || content.length > DISCORD_ANNOUNCEMENT_MAX_LENGTH) {
    return yield* new ChatImportStateError({ expected: "announcement text" });
  }

  const channel = yield* db.chatImportChannel
    .findFirst({
      where: { id: channelId, importId },
      select: { sourceChannelId: true, kind: true, isPrivate: true },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the announcement channel")),
      Effect.map(Option.fromNullable),
    );

  if (Option.isNone(channel)) return yield* new DiscordAnnounceChannelGoneError();
  if (channel.value.isPrivate || !Array.contains(ANNOUNCE_CHANNEL_KINDS, channel.value.kind)) {
    return yield* new ChatImportStateError({ expected: "announcement channel" });
  }

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });

  const { count: claimed } = yield* db.chatImport
    .updateMany({
      where: { id: importId, announcedAt: null },
      data: { announcedAt: new Date(yield* Clock.currentTimeMillis) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to claim the Discord announcement")));

  if (claimed === 0) return { messageUrl: Option.none<string>() };

  const releaseClaim = db.chatImport
    .update({ where: { id: importId }, data: { announcedAt: null } })
    .pipe(
      logAndIgnoreFailure({
        label: "Failed to release the Discord announcement claim",
        context: { importId },
      }),
    );

  const posted = yield* discord
    .createMessage({
      channelId: channel.value.sourceChannelId,
      content,
      components: [{ label: m.chat_import_discord_join_button(), url: discordJoinUrl(joinToken) }],
    })
    .pipe(
      Effect.catchTags({
        DiscordRequestError: ({ reason }) =>
          Match.value(reason).pipe(
            Match.when("forbidden", () => Effect.fail(new DiscordAnnounceMissingAccessError())),
            Match.when("notFound", () => Effect.fail(new DiscordAnnounceChannelGoneError())),
            Match.orElse(() =>
              Effect.fail(new GenericError({ message: "Discord could not post the announcement" })),
            ),
          ),
        DiscordNotConfiguredError: () =>
          Effect.fail(new GenericError({ message: "Discord is not set up right now" })),
      }),
      Effect.onError(() => releaseClaim),
    );

  const messageUrl = discordMessageUrl({
    guildId,
    channelId: posted.channelId,
    messageId: posted.id,
  });

  yield* db.chatImport
    .update({ where: { id: importId }, data: { announcementPermalink: messageUrl } })
    .pipe(Effect.mapError(dbFailure("Failed to record the Discord announcement")));
  yield* db.chatImport
    .updateMany({ where: { id: importId, wizardStep: "announce" }, data: { wizardStep: "extras" } })
    .pipe(Effect.mapError(dbFailure("Failed to record the Discord announcement")));

  yield* analytics.sessionFromAuth(paid).capture("import_announced", {
    import_id: importId,
    provider: chatImport.provider,
    channels: 1,
    failed_channels: 0,
  });

  return { messageUrl: Option.some(messageUrl) };
});

export const skipDiscordAnnouncement = Effect.fn("chatImport.discord.skipAnnouncement")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const { chatImport } = yield* loadDiscordImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  yield* db.chatImport
    .updateMany({ where: { id: importId, wizardStep: "announce" }, data: { wizardStep: "extras" } })
    .pipe(Effect.mapError(dbFailure("Failed to skip the Discord announcement")));

  return { importId };
});
