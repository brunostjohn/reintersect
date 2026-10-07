import type { DiscordComponentInteraction } from "@reintersect/effect/schema";
import type { Redacted } from "effect";
import type {
  ChatChannelConnection,
  ChatChannelRef,
  ChatCommandActor,
} from "#connect/chat/commands/index";
import { DiscordApi, hasPermissions } from "@reintersect/effect/services";
import { Effect, Match, Option, String } from "effect";
import {
  ChatCommandReply,
  cancelledReply,
  captureChatDisconnected,
  disconnectChatChannel,
  forgetChatPerson,
  liveChannel,
  loadChatChannelConnection,
  loadChatChannelPeer,
} from "#connect/chat/commands/index";
import { finalizeChatPeerDisconnect } from "#connect/chat/lifecycle";
import {
  DISCORD_DISCONNECT_CANCEL,
  DISCORD_DISCONNECT_CONFIRM_PREFIX,
  DISCORD_FORGET_CANCEL,
  DISCORD_FORGET_CONFIRM_PREFIX,
  replyToDiscordInteraction,
} from "./commandReplies";

interface ConfirmDisconnectOptions {
  readonly channel: ChatChannelConnection;
  readonly actor: ChatCommandActor;
  readonly permissions: bigint;
  readonly token: Redacted.Redacted<string>;
}

const confirmDisconnect = Effect.fn("connect.discord.confirmDisconnect")(function* ({
  channel,
  actor,
  permissions,
  token,
}: ConfirmDisconnectOptions) {
  const outcome = yield* disconnectChatChannel({
    channel,
    allowed: Effect.sync(
      () =>
        actor.externalUserId === channel.installation.installedByExternalUserId ||
        hasPermissions(permissions, DiscordApi.PermissionFlagsBits.ManageGuild),
    ),
  });

  yield* replyToDiscordInteraction({ token, reply: outcome.reply });

  if (!outcome.disconnected) return;

  yield* captureChatDisconnected(channel);
  yield* finalizeChatPeerDisconnect({
    peer: { id: channel.peerId, kind: channel.provider },
    by: "peer",
  });
});

const failureReply = (customId: string) =>
  Match.value(customId).pipe(
    Match.withReturnType<ChatCommandReply>(),
    Match.when(String.startsWith(DISCORD_DISCONNECT_CONFIRM_PREFIX), () =>
      ChatCommandReply.DisconnectFailed(),
    ),
    Match.when(String.startsWith(DISCORD_FORGET_CONFIRM_PREFIX), () =>
      ChatCommandReply.ForgetFailed(),
    ),
    Match.orElse(() => ChatCommandReply.CommandFailed()),
  );

export interface AnswerDiscordComponentOptions {
  readonly component: DiscordComponentInteraction;
  readonly channel: ChatChannelRef;
  readonly actor: ChatCommandActor;
  readonly permissions: bigint;
}

export const answerDiscordComponent = Effect.fn("connect.discord.answerComponent")(
  function* ({ component, channel, actor, permissions }: AnswerDiscordComponentOptions) {
    const customId = component.data.custom_id;
    const reply = (answer: ChatCommandReply) =>
      replyToDiscordInteraction({ token: component.token, reply: answer });
    const peerAfter = (prefix: string) =>
      loadChatChannelPeer({ ...channel, peerId: customId.slice(prefix.length) });
    const cancel = (cancelled: ChatCommandReply) =>
      Effect.flatMap(loadChatChannelConnection(channel), (found) =>
        reply(cancelledReply(found, cancelled)),
      );

    yield* Match.value(customId).pipe(
      Match.when(String.startsWith(DISCORD_DISCONNECT_CONFIRM_PREFIX), () =>
        Effect.flatMap(peerAfter(DISCORD_DISCONNECT_CONFIRM_PREFIX), (found) =>
          Option.match(found, {
            onNone: () => reply(ChatCommandReply.Help({ channel: found })),
            onSome: (peer) =>
              confirmDisconnect({ channel: peer, actor, permissions, token: component.token }),
          }),
        ),
      ),
      Match.when(DISCORD_DISCONNECT_CANCEL, () => cancel(ChatCommandReply.DisconnectCancelled())),
      Match.when(String.startsWith(DISCORD_FORGET_CONFIRM_PREFIX), () =>
        Effect.flatMap(peerAfter(DISCORD_FORGET_CONFIRM_PREFIX), (found) =>
          Option.match(liveChannel(found), {
            onNone: () => reply(ChatCommandReply.Help({ channel: found })),
            onSome: (peer) => Effect.flatMap(forgetChatPerson({ channel: peer, actor }), reply),
          }),
        ),
      ),
      Match.when(DISCORD_FORGET_CANCEL, () => cancel(ChatCommandReply.ForgetCancelled())),
      Match.orElse(() => Effect.logInfo("Ignored an unknown Discord component", { customId })),
    );
  },
  (effect, { component }) =>
    effect.pipe(
      Effect.catchTag("DbError", (error) =>
        Effect.logError("Failed to answer a Discord component", error).pipe(
          Effect.andThen(
            replyToDiscordInteraction({
              token: component.token,
              reply: failureReply(component.data.custom_id),
            }),
          ),
        ),
      ),
    ),
);
