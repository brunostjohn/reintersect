import type { DiscordDeliveryContext } from "#connect/discord/types";
import { msToSnowflake } from "@reintersect/discord-export";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, String } from "effect";
import {
  DISCORD_ECHO_CLOCK_SKEW,
  DISCORD_ECHO_PAGE_SIZE,
  DISCORD_ECHO_THREAD_CANDIDATES,
} from "#connect/discord/types";
import { peerWebhookId } from "#connect/discord/webhook";

interface EchoCandidate {
  readonly id: string;
  readonly channelId: string;
  readonly content: string;
  readonly webhookId: Option.Option<string>;
  readonly author: { readonly username: string };
}

export interface FindWebhookEchoOptions {
  readonly context: DiscordDeliveryContext;
  readonly threadId: Option.Option<string>;
  readonly attemptStartedAt: Date;
  readonly username: string;
  readonly contents: ReadonlyArray<string>;
}

const isAfter = (id: string, cursor: string) => BigInt(id) > BigInt(cursor);

interface ForumPostCandidatesOptions {
  readonly context: DiscordDeliveryContext;
  readonly after: string;
}

const forumPostCandidates = Effect.fn("connect.discord.forumEchoCandidates")(function* ({
  context,
  after,
}: ForumPostCandidatesOptions) {
  const discord = yield* DiscordConnect;

  const threads = yield* discord.guildActiveThreads(context.guildId);
  const recent = Array.take(
    Array.filter(
      threads,
      ({ id, parentId }) => Option.contains(parentId, context.channelId) && isAfter(id, after),
    ),
    DISCORD_ECHO_THREAD_CANDIDATES,
  );

  return yield* Effect.forEach(recent, ({ id }) =>
    discord.message({ channelId: id, messageId: id }),
  );
});

export const findWebhookEcho = Effect.fn("connect.discord.findWebhookEcho")(function* ({
  context,
  threadId,
  attemptStartedAt,
  username,
  contents,
}: FindWebhookEchoOptions) {
  const discord = yield* DiscordConnect;

  const webhookId = yield* peerWebhookId(context.targetPeer.id);

  if (Option.isNone(webhookId)) return Option.none<EchoCandidate>();

  const after = msToSnowflake(
    attemptStartedAt.getTime() - Duration.toMillis(DISCORD_ECHO_CLOCK_SKEW),
  );
  const candidates: ReadonlyArray<EchoCandidate> = yield* Option.match(threadId, {
    onNone: () =>
      Effect.if(context.forumLike, {
        onTrue: () => forumPostCandidates({ context, after }),
        onFalse: () =>
          discord.messages({ channelId: context.channelId, after, limit: DISCORD_ECHO_PAGE_SIZE }),
      }),
    onSome: (thread) =>
      discord.messages({ channelId: thread, after, limit: DISCORD_ECHO_PAGE_SIZE }),
  });
  const wanted = Array.map(contents, String.trim);
  const echo = Array.findFirst(
    candidates,
    (message) =>
      Option.contains(message.webhookId, webhookId.value) &&
      message.author.username === username &&
      Array.contains(wanted, String.trim(message.content)),
  );

  yield* Effect.annotateCurrentSpan({ "connect.discord.echoFound": Option.isSome(echo) });

  return echo;
});
