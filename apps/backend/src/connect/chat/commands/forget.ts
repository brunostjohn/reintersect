import type { ChatChannelConnection, ChatCommandActor } from "./types";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { Effect } from "effect";
import { captureChatForgetMe } from "./analytics";
import { ChatCommandReply } from "./types";

const FORGET_JOB_OPTIONS = {
  attempts: 4,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export interface ForgetChatPersonOptions {
  readonly channel: ChatChannelConnection;
  readonly actor: ChatCommandActor;
}

export const forgetChatPerson = Effect.fn("connect.chat.forgetPerson")(
  function* ({ channel, actor }: ForgetChatPersonOptions) {
    const schedule = yield* BackgroundJobs;

    yield* Effect.annotateCurrentSpan({
      "connect.chat.provider": channel.provider,
      "connect.peer_id": channel.peerId,
    });

    yield* schedule("connect-chat-forget-person", {
      payload: { peerId: channel.peerId, externalUserId: actor.externalUserId },
      ...FORGET_JOB_OPTIONS,
    });
    yield* captureChatForgetMe({ channel, actor });

    return ChatCommandReply.ForgetQueued();
  },
  Effect.catchTags({
    AddJobError: (error) =>
      Effect.logError("Could not schedule forgetting a chat person", error).pipe(
        Effect.as(ChatCommandReply.ForgetFailed()),
      ),
    GetQueueError: (error) =>
      Effect.logError("Could not find the forget queue", error).pipe(
        Effect.as(ChatCommandReply.ForgetFailed()),
      ),
  }),
);
