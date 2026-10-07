import type { ChosenDiscordChannel, DiscordConnectInstallation } from "./types";
import { ConnectDiscordChannelUnavailableError } from "@reintersect/effect/errors";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { classifyDiscordChannel, isForumLikeKind, loadDiscordGuildAccess } from "./access";

const unavailable = (reason: ConnectDiscordChannelUnavailableError["reason"]) =>
  new ConnectDiscordChannelUnavailableError({ reason });

export interface ResolveDiscordChoiceOptions {
  readonly installation: DiscordConnectInstallation;
  readonly installerUserId: string;
  readonly channelId: string;
  readonly defaultTagId: Option.Option<string>;
}

export const resolveDiscordChoice = Effect.fn("connect.discord.resolveChoice")(function* ({
  installation,
  installerUserId,
  channelId,
  defaultTagId,
}: ResolveDiscordChoiceOptions) {
  const discord = yield* DiscordConnect;

  const access = yield* loadDiscordGuildAccess({
    guildId: installation.externalWorkspaceId,
    installerUserId,
  });
  const channel = yield* discord
    .channel(channelId)
    .pipe(
      Effect.catchTag("DiscordRequestError", (error) =>
        Effect.fail(
          error.reason === "notFound" || error.reason === "forbidden"
            ? unavailable("not_found")
            : error,
        ),
      ),
    );

  if (!Option.contains(channel.guildId, installation.externalWorkspaceId)) {
    return yield* unavailable("not_found");
  }

  const classified = yield* classifyDiscordChannel({ access, channel }).pipe(
    Effect.catchTag("NoSuchElementException", () => unavailable("not_found")),
  );

  if (Array.isNonEmptyReadonlyArray(classified.missing)) {
    return yield* unavailable("missing_permissions");
  }

  const tag = Option.filter(
    defaultTagId,
    (id) =>
      isForumLikeKind(classified.kind) &&
      Array.some(classified.tags, (option) => option.id === id && !option.moderated),
  );

  if (classified.requireTag && Option.isNone(tag)) return yield* unavailable("tag_required");

  return {
    id: classified.id,
    name: classified.name,
    kind: classified.kind,
    private: classified.private,
    defaultTagId: tag,
  } satisfies ChosenDiscordChannel;
});
