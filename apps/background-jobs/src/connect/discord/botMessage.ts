import type { DiscordEmbedBody, DiscordMessageComponent } from "@reintersect/effect/services";
import type {
  DiscordConversation,
  DiscordDeliveryContext,
  DiscordMessageLocation,
} from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { msToSnowflake } from "@reintersect/discord-export";
import { DiscordRequestError } from "@reintersect/effect/errors";
import {
  classifyDiscordDeliveryFailure,
  DiscordApi,
  DiscordConnect,
} from "@reintersect/effect/services";
import { Array, Data, Duration, Effect, Option, pipe } from "effect";
import {
  discordMessageChannelId,
  discordMessageThreadId,
  ensureDiscordThread,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { DISCORD_ECHO_CLOCK_SKEW, DISCORD_ECHO_PAGE_SIZE } from "#connect/discord/types";
import { ensureReplica } from "#connect/replicas";
import { contentHash } from "#connect/transform";
import { CONNECT_NOT_POSTABLE_CODE } from "#connect/types";

const NO_MENTIONS = { users: [] };

export interface DiscordLink {
  readonly label: string;
  readonly url: string;
}

export const linkButtons = (links: ReadonlyArray<DiscordLink>) =>
  Array.match(links, {
    onEmpty: () => [],
    onNonEmpty: (present): ReadonlyArray<DiscordMessageComponent> => [
      {
        type: DiscordApi.ComponentType.ActionRow,
        components: Array.map(
          present,
          ({ label, url }): DiscordApi.APIButtonComponentWithURL => ({
            type: DiscordApi.ComponentType.Button,
            style: DiscordApi.ButtonStyle.Link,
            label,
            url,
          }),
        ),
      },
    ],
  });

export interface DiscordBotRendering {
  readonly embeds: ReadonlyArray<DiscordEmbedBody>;
  readonly components: ReadonlyArray<DiscordMessageComponent>;
  readonly hash: string;
}

export const botRendering = (
  embeds: ReadonlyArray<DiscordEmbedBody>,
  links: ReadonlyArray<DiscordLink>,
): DiscordBotRendering => {
  const components = linkButtons(links);

  return { embeds, components, hash: contentHash({ embeds, components }) };
};

export type DiscordBotMessageResult = Data.TaggedEnum<{
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  Posted: {};
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  Updated: {};
  Skipped: { readonly reason: string };
}>;

export const DiscordBotMessageResult = Data.taggedEnum<DiscordBotMessageResult>();

export const isDiscordMessageGone = (error: unknown) =>
  error instanceof DiscordRequestError && classifyDiscordDeliveryFailure(error).kind === "done";

interface ReplicaKey {
  readonly objectId: string;
  readonly peerId: string;
}

export const postedLocation = (replica: {
  readonly chatMessageId: string | null;
  readonly chatThreadId: string | null;
}) =>
  Option.map(
    Option.fromNullable(replica.chatMessageId),
    (messageId): DiscordMessageLocation => ({
      chatMessageId: messageId,
      chatThreadId: replica.chatThreadId,
    }),
  );

export const findDiscordMessageReplica = Effect.fn("connect.discord.findMessageReplica")(function* (
  key: ReplicaKey,
) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: key },
    select: {
      id: true,
      chatMessageId: true,
      chatAnchorId: true,
      chatThreadId: true,
      contentHash: true,
      state: true,
    },
  });

  return Option.fromNullable(replica);
});

export interface UpdateDiscordBotMessageOptions {
  readonly context: Pick<DiscordDeliveryContext, "channelId" | "forumLike">;
  readonly replicaId: string;
  readonly location: DiscordMessageLocation;
  readonly contentHash: string | null;
  readonly rendering: DiscordBotRendering;
}

export const updateDiscordBotMessage = Effect.fn("connect.discord.updateBotMessage")(function* ({
  context,
  replicaId,
  location,
  contentHash: currentHash,
  rendering,
}: UpdateDiscordBotMessageOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  if (currentHash === rendering.hash) {
    return DiscordBotMessageResult.Skipped({ reason: "unchanged" });
  }

  const updated = yield* discord
    .editBotMessage({
      channelId: discordMessageChannelId(context, location),
      messageId: location.chatMessageId,
      embeds: rendering.embeds,
      components: rendering.components,
      allowedMentions: NO_MENTIONS,
    })
    .pipe(
      withUnarchivedThread(discordMessageThreadId(context, location)),
      Effect.as(true),
      Effect.catchIf(isDiscordMessageGone, () => Effect.succeed(false)),
    );

  if (!updated) return DiscordBotMessageResult.Skipped({ reason: "remote_missing" });

  yield* db.connectReplica.update({
    where: { id: replicaId },
    data: { contentHash: rendering.hash },
    select: { id: true },
  });

  return DiscordBotMessageResult.Updated();
});

interface BotEchoOptions {
  readonly context: DiscordDeliveryContext;
  readonly conversation: Option.Option<DiscordConversation>;
  readonly rendering: DiscordBotRendering;
}

const findBotEcho = Effect.fn("connect.discord.findBotEcho")(function* ({
  context,
  conversation,
  rendering,
}: BotEchoOptions) {
  const discord = yield* DiscordConnect;

  const thread = Option.match(conversation, {
    onNone: () => Option.some(context.channelId),
    onSome: ({ threadId, anchorId }) =>
      Option.orElse(threadId, () => Option.liftPredicate(anchorId, () => context.forumLike)),
  });
  const attempt = Option.fromNullable(context.delivery.attemptStartedAt);

  if (Option.isNone(thread) || Option.isNone(attempt)) return Option.none<string>();

  const after = msToSnowflake(attempt.value.getTime() - Duration.toMillis(DISCORD_ECHO_CLOCK_SKEW));
  const messages = yield* discord.messages({
    channelId: thread.value,
    after,
    limit: DISCORD_ECHO_PAGE_SIZE,
  });
  const [wanted] = rendering.embeds;

  return pipe(
    Array.findFirst(
      messages,
      ({ author, webhookId, embeds: [embed] }) =>
        author.id === context.botUserId &&
        Option.isNone(webhookId) &&
        embed !== undefined &&
        Option.getOrUndefined(embed.title) === wanted?.title &&
        Option.getOrUndefined(embed.description) === wanted?.description,
    ),
    Option.map(({ id }) => id),
  );
});

export interface UpsertDiscordBotMessageOptions {
  readonly context: DiscordDeliveryContext;
  readonly objectId: string;
  readonly conversation: Option.Option<DiscordConversation>;
  readonly rootPostId: string;
  readonly rendering: DiscordBotRendering;
  readonly postable: boolean;
}

interface RecordBotMessageOptions {
  readonly replicaId: string;
  readonly messageId: string;
  readonly anchorId: string;
  readonly threadId: string | null;
  readonly hash: string;
}

const recordBotMessage = Effect.fn("connect.discord.recordBotMessage")(function* ({
  replicaId,
  messageId,
  anchorId,
  threadId,
  hash,
}: RecordBotMessageOptions) {
  const db = yield* PrismaService;

  yield* db.connectReplica.update({
    where: { id: replicaId },
    data: {
      chatMessageId: messageId,
      chatAnchorId: anchorId,
      chatThreadId: threadId,
      contentHash: hash,
      state: "live",
    },
    select: { id: true },
  });
});

export const upsertDiscordBotMessage = Effect.fn("connect.discord.upsertBotMessage")(function* ({
  context,
  objectId,
  conversation,
  rootPostId,
  rendering,
  postable,
}: UpsertDiscordBotMessageOptions) {
  const discord = yield* DiscordConnect;

  const key = { objectId, peerId: context.targetPeer.id };
  const existing = yield* findDiscordMessageReplica(key);

  if (Option.exists(existing, ({ state }) => state !== "live")) {
    return DiscordBotMessageResult.Skipped({ reason: "retracted" });
  }

  const posted = Option.flatMap(existing, (replica) =>
    Option.map(postedLocation(replica), (location) => ({ ...replica, location })),
  );

  if (Option.isSome(posted)) {
    const { id, location, contentHash: currentHash } = posted.value;

    return yield* updateDiscordBotMessage({
      context,
      replicaId: id,
      location,
      contentHash: currentHash,
      rendering,
    });
  }

  if (!postable) return DiscordBotMessageResult.Skipped({ reason: CONNECT_NOT_POSTABLE_CODE });

  const pending = yield* ensureReplica(key);
  const threadId = yield* Effect.transposeMapOption(conversation, (opened) =>
    ensureDiscordThread({ context, conversation: opened, rootPostId }),
  );
  const echo = yield* Effect.transposeMapOption(existing, () =>
    findBotEcho({ context, conversation, rendering }),
  ).pipe(Effect.map(Option.flatten));
  const messageId = yield* Option.match(echo, {
    onSome: Effect.succeed,
    onNone: () =>
      discord
        .createBotMessage({
          channelId: Option.getOrElse(threadId, () => context.channelId),
          embeds: rendering.embeds,
          components: rendering.components,
          allowedMentions: NO_MENTIONS,
        })
        .pipe(Effect.map(({ id }) => id)),
  });

  yield* recordBotMessage({
    replicaId: pending.id,
    messageId,
    anchorId: Option.match(conversation, {
      onNone: () => messageId,
      onSome: ({ anchorId }) => anchorId,
    }),
    threadId: Option.getOrNull(threadId),
    hash: rendering.hash,
  });

  return DiscordBotMessageResult.Posted();
});
