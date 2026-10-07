import type { DiscordChannel } from "@reintersect/effect/services";
import type { ClassifiedDiscordChannel, DiscordConnectInstallation } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  ConnectDiscordHandoffInvalidError,
  ConnectDiscordInstallationRevokedError,
} from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Option, Order, pipe, String } from "effect";
import { chatInstallHandoffStore } from "#connect/chat/installSession";
import { readOneTime } from "#connect/oneTimeStore";
import { DbError } from "#errors/index";
import { classifyDiscordChannel, discordCategories, loadDiscordGuildAccess } from "./access";

interface Positioned {
  readonly id: string;
  readonly position: number;
}

const BY_POSITION = Order.combine(
  Order.mapInput(Order.number, ({ position }: Positioned) => position),
  Order.combine(
    Order.mapInput(Order.number, ({ id }: Positioned) => id.length),
    Order.mapInput(Order.string, ({ id }: Positioned) => id),
  ),
);

const SAME_CATEGORY = Option.getEquivalence(String.Equivalence);

const dbFailure = (message: string) => () => new DbError({ message });

export const loadDiscordInstallSession = Effect.fn("connect.discord.loadInstallSession")(function* (
  nonce: string,
) {
  const db = yield* PrismaService;

  const handoff = yield* readOneTime({ store: chatInstallHandoffStore("discord"), id: nonce }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new ConnectDiscordHandoffInvalidError()),
        onSome: Effect.succeed,
      }),
    ),
  );
  const row = yield* db.connectChatInstallation
    .findFirst({ where: { id: handoff.installationId, provider: "discord" } })
    .pipe(Effect.mapError(dbFailure("Failed to load the Discord installation")));
  const installation = yield* Option.fromNullable(row).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectDiscordHandoffInvalidError()),
  );

  if (installation.status === "revoked") {
    return yield* new ConnectDiscordInstallationRevokedError();
  }

  return { handoff, installation };
});

interface TakenChannelsOptions {
  readonly installation: DiscordConnectInstallation;
  readonly inviteToken: string;
}

const loadTakenChannels = Effect.fn("connect.discord.loadTakenChannels")(function* ({
  installation,
  inviteToken,
}: TakenChannelsOptions) {
  const db = yield* PrismaService;

  const taken = yield* db.teamConnectionPeer
    .findMany({
      where: {
        chatInstallation: {
          provider: "discord",
          externalWorkspaceId: installation.externalWorkspaceId,
          appId: installation.appId,
        },
        chatChannelId: { not: null },
        status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
        NOT: { status: "paused", connection: { invites: { some: { id: inviteToken } } } },
      },
      select: { chatChannelId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connected Discord channels")));

  return Array.filterMap(taken, ({ chatChannelId }) => Option.fromNullable(chatChannelId));
});

interface GroupChannelsOptions {
  readonly channels: ReadonlyArray<ClassifiedDiscordChannel>;
  readonly categories: ReadonlyArray<DiscordChannel>;
  readonly takenIds: ReadonlyArray<string>;
}

const groupByCategory = ({ channels, categories, takenIds }: GroupChannelsOptions) => {
  const ordered = Array.sort(categories, BY_POSITION);
  const categoryOf = (categoryId: Option.Option<string>) =>
    Option.flatMap(categoryId, (id) => Array.findFirst(ordered, (category) => category.id === id));
  const rank = ({ categoryId }: ClassifiedDiscordChannel) =>
    Option.match(categoryId, {
      onNone: () => -1,
      onSome: (id) =>
        Option.getOrElse(
          Array.findFirstIndex(ordered, (category) => category.id === id),
          () => ordered.length,
        ),
    });

  const sorted = Array.sort(
    channels,
    Order.combine(Order.mapInput(Order.number, rank), BY_POSITION),
  );

  return Array.match(sorted, {
    onEmpty: () => [],
    onNonEmpty: (present) =>
      Array.map(
        Array.groupWith(present, (left, right) => SAME_CATEGORY(left.categoryId, right.categoryId)),
        (group) => {
          const { categoryId } = Array.headNonEmpty(group);

          return {
            id: Option.getOrNull(categoryId),
            name: pipe(
              categoryOf(categoryId),
              Option.flatMap(({ name }) => name),
              Option.getOrNull,
            ),
            channels: Array.map(group, (channel) => ({
              id: channel.id,
              name: channel.name,
              kind: channel.kind,
              private: channel.private,
              missing: channel.missing,
              requireTag: channel.requireTag,
              tags: channel.tags,
              connectedElsewhere: Array.contains(takenIds, channel.id),
            })),
          };
        },
      ),
  });
};

export interface ListDiscordInstallChannelsOptions {
  readonly nonce: string;
}

export const listDiscordInstallChannels = Effect.fn("connect.discord.listInstallChannels")(
  function* ({ nonce }: ListDiscordInstallChannelsOptions) {
    const discord = yield* DiscordConnect;

    const { handoff, installation } = yield* loadDiscordInstallSession(nonce);

    const guildId = installation.externalWorkspaceId;
    const access = yield* loadDiscordGuildAccess({
      guildId,
      installerUserId: handoff.installerUserId,
    });
    const channels = yield* discord.guildChannels(guildId);
    const takenIds = yield* loadTakenChannels({ installation, inviteToken: handoff.inviteToken });

    return {
      installation: {
        guildName: installation.externalWorkspaceName,
        guildIconUrl: installation.externalWorkspaceIconUrl,
      },
      categories: groupByCategory({
        channels: Array.filterMap(channels, (channel) =>
          classifyDiscordChannel({ access, channel }),
        ),
        categories: discordCategories(channels),
        takenIds,
      }),
    };
  },
);
