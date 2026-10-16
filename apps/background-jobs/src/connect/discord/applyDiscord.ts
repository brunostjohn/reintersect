import type { FileSystem, HttpClient } from "@effect/platform";
import type {
  ConnectChatChannelKind,
  TeamConnectionPeer,
} from "@reintersect/database/generatedClient";
import type { DiscordError } from "@reintersect/effect/errors";
import type { AnalyticsService, S3Service } from "@reintersect/effect/services";
import type { ChatApplyResult } from "#connect/chat/types";
import type {
  DiscordInboundBase,
  DiscordInboundContext,
  DiscordInboundMessage,
  DiscordInboundOrigin,
  DiscordReactionChange,
} from "#connect/discord/event";
import type { DiscordThreadRename } from "#connect/discord/inboundThreads";
import type { ApplyDeliveryOptions } from "#connect/types";
import type { BackgroundJobs } from "#exports/services/backgroundJobs";
import { PrismaService } from "@reintersect/database";
import { classifyDiscordDeliveryFailure, DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Either, Match, Option } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { inApplyTransaction, loadApplyConnection } from "#connect/apply";
import { runChatBurstFollowUp } from "#connect/chat/burstFollowUp";
import { provisionalChatTitle } from "#connect/chat/content";
import { releaseStaged } from "#connect/chat/files";
import { placeChatMessage } from "#connect/chat/placement";
import { withoutBurst, writeEdit, writeInbound } from "#connect/chat/write";
import { messageAuthor, resolveDiscordActor } from "#connect/discord/actors";
import { convertDiscordInbound } from "#connect/discord/content";
import { classifyDiscordEvent, loadDiscordEvent } from "#connect/discord/event";
import { stageDiscordFiles } from "#connect/discord/files";
import { discordInboundLines } from "#connect/discord/inboundKinds";
import { advanceDiscordCursor, writeDiscordChatMessage } from "#connect/discord/inboundMessages";
import { prepareDiscordReaction, writeDiscordReaction } from "#connect/discord/inboundReactions";
import { refreshDiscordMessage } from "#connect/discord/inboundRefresh";
import {
  applyThreadDeleted,
  applyThreadRenamed,
  applyThreadStarted,
  discordPlacementInput,
  NOTHING_RENAMED,
} from "#connect/discord/inboundThreads";
import { DISCORD_FOLLOW_REACTION } from "#connect/discord/types";
import { chatMirrorHooks, mirrorsChatMessages } from "#connect/messages/hooks";
import { ChatMirrorHooks } from "#connect/messages/types";
import { runFollowUp } from "#connect/reintersect/followUps";
import { skipped } from "#connect/reintersect/mirror";
import { applyDelete } from "#connect/reintersect/retract";
import { MirrorFollowUp } from "#connect/reintersect/types";
import {
  ApplyOutcome,
  ConnectApplyRateLimitedError,
  ConnectApplyRowTerminalError,
} from "#connect/types";

const FORUM_KINDS: ReadonlyArray<ConnectChatChannelKind> = ["forum", "media"];

const discordOrigin = (sourcePeer: TeamConnectionPeer, guildId: string) =>
  Option.match(Option.fromNullable(sourcePeer.chatChannelId), {
    onNone: () => Effect.fail(new ConnectApplyRowTerminalError({ code: "discord_origin_missing" })),
    onSome: (channelId) =>
      Effect.succeed<DiscordInboundOrigin>({
        guildId,
        channelId,
        channelName: sourcePeer.chatChannelName ?? channelId,
        forumLike: Array.some(FORUM_KINDS, (kind) => kind === sourcePeer.chatChannelKind),
      }),
  });

const inTransaction = <E, R>(
  base: DiscordInboundBase,
  write: (context: DiscordInboundContext) => Effect.Effect<ChatApplyResult, E, R>,
) =>
  inApplyTransaction({
    deliveryId: base.delivery.id,
    notPending: withoutBurst,
    write: (tx) => write({ ...base, tx }),
  });

const isEcho = Effect.fn("connect.discord.isEcho")(function* (peerId: string, messageId: string) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { peerId_chatMessageId: { peerId, chatMessageId: messageId } },
    select: { object: { select: { originPeerId: true } } },
  });

  return replica !== null && replica.object.originPeerId !== peerId;
});

const applyPosted = Effect.fn("connect.discord.applyPosted")(function* (
  base: DiscordInboundBase,
  message: DiscordInboundMessage,
) {
  const { sourcePeer, targetPeer, connection, discord } = base;
  const { wire, createdAt } = message;

  if (yield* isEcho(sourcePeer.id, wire.id)) return withoutBurst(skipped("echo"));

  const author = yield* resolveDiscordActor({
    sourcePeer,
    guildId: discord.guildId,
    author: messageAuthor(message),
    at: createdAt,
  });
  const converted = yield* convertDiscordInbound(base, message);
  const provisionalTitle = yield* provisionalChatTitle({
    provider: "discord",
    plainText: converted.plainText,
    createdAt,
  });
  const input = yield* discordPlacementInput({ base, message, provisionalTitle });
  const lines = discordInboundLines(discord.guildId, wire);
  const staged = yield* stageDiscordFiles({
    message,
    guildId: discord.guildId,
    targetPeer,
    createdByMemberId: connection.createdByMemberId,
  });

  if (yield* mirrorsChatMessages(targetPeer)) {
    return yield* inTransaction(base, (context) =>
      writeDiscordChatMessage({
        context,
        input,
        createdAt,
        authorActorId: author.id,
        converted,
        staged,
        standIn: lines.standIn,
      }).pipe(Effect.map(withoutBurst)),
    ).pipe(Effect.ensuring(Effect.ignore(releaseStaged(staged))));
  }

  return yield* inTransaction(base, (context) =>
    Effect.gen(function* () {
      const placement = yield* placeChatMessage({
        connectionId: connection.id,
        peerId: sourcePeer.id,
        message: input,
        provisionalTitle,
      });

      yield* advanceDiscordCursor(sourcePeer.id, wire.id);

      return yield* writeInbound({
        context,
        placement,
        createdAt,
        authorActorId: author.id,
        converted,
        staged,
        standIn: lines.standIn,
      });
    }),
  ).pipe(Effect.ensuring(Effect.ignore(releaseStaged(staged))));
});

const applyEdited = Effect.fn("connect.discord.applyEdited")(function* (
  base: DiscordInboundBase,
  { message, editedAt }: { readonly message: DiscordInboundMessage; readonly editedAt: Date },
) {
  const converted = yield* convertDiscordInbound(base, message);

  return yield* inTransaction(base, (context) =>
    Effect.map(
      writeEdit({
        context,
        messageId: message.wire.id,
        converted,
        editedAt,
        lines: discordInboundLines(base.discord.guildId, message.wire),
      }),
      withoutBurst,
    ),
  );
});

const applyReacted = Effect.fn("connect.discord.applyReacted")(function* (
  base: DiscordInboundBase,
  change: DiscordReactionChange,
) {
  const prepared = yield* prepareDiscordReaction(base, change);

  return yield* Either.match(prepared, {
    onLeft: (reason) => Effect.succeed(withoutBurst(skipped(reason))),
    onRight: (write) =>
      inTransaction(base, (context) =>
        Effect.map(writeDiscordReaction(context, write), withoutBurst),
      ),
  });
});

const applyRenamed = Effect.fn("connect.discord.applyRenamed")(function* (
  base: DiscordInboundBase,
  rename: DiscordThreadRename,
) {
  const { delivery, connection, sourcePeer, targetPeer } = base;
  const { mirror, renamed } = yield* inApplyTransaction({
    deliveryId: delivery.id,
    notPending: (skip) => ({ mirror: skip, renamed: NOTHING_RENAMED }),
    write: (tx) => applyThreadRenamed({ ...base, tx }, rename),
  });

  yield* Effect.forEach(
    renamed,
    (postId) =>
      runFollowUp({
        followUp: MirrorFollowUp.PostEdited({ postId }),
        delivery,
        connection,
        sourcePeer,
        targetPeer,
      }).pipe(
        Effect.catchTag("PrismaConnectionError", (cause) =>
          Effect.logWarning("Failed to sync a renamed Discord conversation", { cause, postId }),
        ),
      ),
    { discard: true },
  );

  return withoutBurst(mirror);
});

interface FollowReactionOptions {
  readonly connectionId: string;
  readonly channelId: string;
  readonly anchorId: string;
}

const addFollowReaction = Effect.fn("connect.discord.acknowledgeAnchor")(function* ({
  connectionId,
  channelId,
  anchorId,
}: FollowReactionOptions) {
  const discord = yield* DiscordConnect;

  const settle = (error: DiscordError) =>
    Match.value(classifyDiscordDeliveryFailure(error)).pipe(
      Match.withReturnType<Effect.Effect<boolean, ConnectApplyRateLimitedError>>(),
      Match.when({ kind: "rateLimited" }, ({ retryAfterMs }) =>
        Effect.fail(new ConnectApplyRateLimitedError({ retryAfterMs })),
      ),
      Match.orElse(({ kind }) =>
        Effect.logWarning("Failed to react to a Discord conversation", { kind, connectionId }).pipe(
          Effect.as(false),
        ),
      ),
    );

  return yield* discord
    .addOwnReaction({ channelId, messageId: anchorId, emoji: { name: DISCORD_FOLLOW_REACTION } })
    .pipe(
      Effect.as(true),
      Effect.catchTags({ DiscordNotConfiguredError: settle, DiscordRequestError: settle }),
    );
});

const applyDiscordOrigin = Effect.fn("connect.discord.apply")(function* ({
  delivery,
  sourcePeer,
  targetPeer,
}: ApplyDeliveryOptions) {
  const stored = yield* loadDiscordEvent(delivery.externalEventId);

  if (Option.isNone(stored)) return ApplyOutcome.skipped({ reason: "event_unavailable" });

  const inbound = classifyDiscordEvent(stored.value);

  yield* Effect.annotateCurrentSpan({ "connect.discord.event": inbound._tag });

  if (inbound._tag === "Ignored") return ApplyOutcome.skipped({ reason: inbound.reason });

  const connection = yield* loadApplyConnection(delivery.connectionId);
  const discord = yield* discordOrigin(sourcePeer, stored.value.guildId);
  const base: DiscordInboundBase = {
    delivery,
    sourcePeer,
    targetPeer,
    connection,
    originOrgName: sourcePeer.displayName,
    discord,
  };
  const result = yield* Match.value(inbound).pipe(
    Match.tagsExhaustive({
      Posted: ({ message }) => applyPosted(base, message),
      Edited: (edited) => applyEdited(base, edited),
      EmbedsUpdated: ({ channelId, messageId }) =>
        refreshDiscordMessage({ base, channelId, messageId }).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.succeed(withoutBurst(skipped("not_mirrored"))),
              onSome: (edited) => applyEdited(base, edited),
            }),
          ),
        ),
      Deleted: ({ messageId }) =>
        inTransaction(base, (context) =>
          Effect.map(
            applyDelete({ ...context, delivery: { ...delivery, sourceRowId: messageId } }),
            withoutBurst,
          ),
        ),
      Reacted: ({ change }) => applyReacted(base, change),
      ThreadStarted: ({ threadId }) =>
        inTransaction(base, (context) =>
          Effect.map(applyThreadStarted(context, threadId), withoutBurst),
        ),
      ThreadRenamed: (rename) => applyRenamed(base, rename),
      ThreadDeleted: ({ threadId }) =>
        inTransaction(base, (context) =>
          Effect.map(applyThreadDeleted(context, threadId), withoutBurst),
        ),
    }),
  );
  const anchorChannelId =
    inbound._tag === "Posted" ? inbound.message.wire.channelId : discord.channelId;

  yield* Effect.transposeMapOption(result.mirror.followUp, (followUp) =>
    runFollowUp({ followUp, delivery, connection, sourcePeer, targetPeer }).pipe(
      Effect.catchTag("PrismaConnectionError", (cause) =>
        Effect.logWarning("Failed to run connect Discord follow-ups", {
          cause,
          deliveryId: delivery.id.toString(),
        }),
      ),
    ),
  );
  yield* Effect.transposeMapOption(result.burst, (followUp) =>
    runChatBurstFollowUp({
      provider: "discord",
      chatPeerId: sourcePeer.id,
      followUp,
      addFollowReaction: (anchorId) =>
        addFollowReaction({ connectionId: connection.id, channelId: anchorChannelId, anchorId }),
    }),
  );

  return result.mirror.outcome;
});

export class DiscordOriginApplier extends Effect.Service<DiscordOriginApplier>()(
  "@reintersect/background-jobs/connect/DiscordOriginApplier",
  {
    dependencies: [CircleTimelineWriter.Default, DiscordConnect.Default],

    effect: Effect.gen(function* () {
      const context = yield* Effect.context<
        | PrismaService
        | CircleTimelineWriter
        | BackgroundJobs
        | AnalyticsService
        | DiscordConnect
        | S3Service
        | FileSystem.FileSystem
        | HttpClient.HttpClient
      >();
      const hooks = yield* chatMirrorHooks;

      const apply = (options: ApplyDeliveryOptions) =>
        applyDiscordOrigin(options).pipe(
          Effect.provideService(ChatMirrorHooks, hooks),
          Effect.provide(context),
        );

      return { apply };
    }),
  },
) {}
