import type { ConnectChatCommandName } from "@reintersect/effect/services";
import type { ChatChannelConnection, ChatChannelRef, ChatCommandActor } from "./types";
import { Effect, Match, Option, Schema } from "effect";
import { captureChatCommand } from "./analytics";
import { liveChannel, loadChatChannelConnection } from "./channel";
import { ChatCommandReply } from "./types";

const ChatCommandWordSchema = Schema.transformLiterals(
  ["help", "help"],
  ["status", "status"],
  ["link", "link"],
  ["disconnect", "disconnect"],
  ["forget-me", "forget_me"],
);

export const chatCommandName = (word: string) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ChatCommandWordSchema)(word === "" ? "help" : word),
    () => "unknown" as const,
  );

const answer = (command: ConnectChatCommandName, channel: Option.Option<ChatChannelConnection>) =>
  Option.match(liveChannel(channel), {
    onNone: () => ChatCommandReply.Help({ channel }),
    onSome: (live) =>
      Match.value(command).pipe(
        Match.withReturnType<ChatCommandReply>(),
        Match.when("status", () => ChatCommandReply.Status({ channel: live })),
        Match.when("link", () => ChatCommandReply.Link({ channel: live })),
        Match.when("disconnect", () => ChatCommandReply.DisconnectConfirm({ channel: live })),
        Match.when("forget_me", () => ChatCommandReply.ForgetConfirm({ channel: live })),
        Match.orElse(() => ChatCommandReply.Help({ channel })),
      ),
  });

export interface ResolveChatCommandOptions {
  readonly channel: ChatChannelRef;
  readonly command: ConnectChatCommandName;
  readonly actor: ChatCommandActor;
}

export const resolveChatCommand = Effect.fn("connect.chat.resolveCommand")(function* ({
  channel: ref,
  command,
  actor,
}: ResolveChatCommandOptions) {
  yield* Effect.annotateCurrentSpan({
    "connect.chat.provider": ref.provider,
    "connect.chat.command": command,
  });

  const channel = yield* loadChatChannelConnection(ref);

  yield* Effect.transposeMapOption(liveChannel(channel), (live) =>
    captureChatCommand({ channel: live, actor, command }),
  );

  return answer(command, channel);
});

export const cancelledReply = (
  channel: Option.Option<ChatChannelConnection>,
  cancelled: ChatCommandReply,
) =>
  Option.match(liveChannel(channel), {
    onNone: () => ChatCommandReply.Help({ channel }),
    onSome: () => cancelled,
  });
