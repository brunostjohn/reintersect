import type { SlackError } from "@reintersect/effect/errors";
import type { SlackBlock } from "@reintersect/effect/services";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Data, Effect, Option } from "effect";
import { ensureReplica } from "#connect/replicas";
import { adoptEcho, withMirrorMarker } from "#connect/slack/reconcile";
import { CONNECT_NOT_POSTABLE_CODE } from "#connect/types";

export interface SlackBotRendering {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly hash: string;
}

export type BotMessageResult = Data.TaggedEnum<{
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  Posted: {};
  // biome-ignore lint/complexity/noBannedTypes: Data.TaggedEnum spells a field-less variant as {}.
  Updated: {};
  Skipped: { readonly reason: string };
}>;

export const BotMessageResult = Data.taggedEnum<BotMessageResult>();

export const isMessageGone = (error: SlackError) =>
  error._tag === "SlackApiError" &&
  error.cause._tag === "SlackPlatformCause" &&
  error.cause.code === "message_not_found";

interface ReplicaKey {
  readonly objectId: string;
  readonly peerId: string;
}

export const findSlackMessageReplica = Effect.fn("connect.slack.findMessageReplica")(function* (
  key: ReplicaKey,
) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: key },
    select: { id: true, chatMessageId: true, chatAnchorId: true, contentHash: true, state: true },
  });

  return Option.fromNullable(replica);
});

export interface UpdateBotMessageOptions {
  readonly context: Pick<SlackDeliveryContext, "token" | "channelId">;
  readonly replicaId: string;
  readonly ts: string;
  readonly contentHash: string | null;
  readonly rendering: SlackBotRendering;
}

export const updateBotMessage = Effect.fn("connect.slack.updateBotMessage")(function* ({
  context,
  replicaId,
  ts,
  contentHash,
  rendering,
}: UpdateBotMessageOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  if (contentHash === rendering.hash) return BotMessageResult.Skipped({ reason: "unchanged" });

  const updated = yield* slack
    .updateMessage({
      token: context.token,
      channelId: context.channelId,
      ts,
      text: rendering.text,
      blocks: rendering.blocks,
    })
    .pipe(
      Effect.as(true),
      Effect.catchIf(isMessageGone, () => Effect.succeed(false)),
    );

  if (!updated) return BotMessageResult.Skipped({ reason: "remote_missing" });

  yield* db.connectReplica.update({
    where: { id: replicaId },
    data: { contentHash: rendering.hash },
    select: { id: true },
  });

  return BotMessageResult.Updated();
});

export interface UpsertBotMessageOptions {
  readonly context: SlackDeliveryContext;
  readonly objectId: string;
  readonly threadTs: Option.Option<string>;
  readonly rendering: SlackBotRendering;
  readonly postable: boolean;
}

interface MessageReplica {
  readonly id: string;
  readonly chatMessageId: string | null;
  readonly contentHash: string | null;
}

const postedMessage = Effect.fn("connect.slack.postedBotMessage")(function* (
  context: SlackDeliveryContext,
  key: ReplicaKey,
  replica: MessageReplica,
) {
  if (replica.chatMessageId !== null) return Option.some({ ...replica, ts: replica.chatMessageId });

  const adopted = yield* adoptEcho({
    delivery: context.delivery,
    installationId: context.installationId,
    channelId: context.channelId,
    replicaId: replica.id,
  });

  if (!adopted) return Option.none();

  const refreshed = yield* findSlackMessageReplica(key);

  return Option.flatMap(refreshed, (row) =>
    Option.map(Option.fromNullable(row.chatMessageId), (ts) => ({ ...row, ts })),
  );
});

export const upsertBotMessage = Effect.fn("connect.slack.upsertBotMessage")(function* ({
  context,
  objectId,
  threadTs,
  rendering,
  postable,
}: UpsertBotMessageOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const key = { objectId, peerId: context.targetPeer.id };
  const existing = yield* findSlackMessageReplica(key);

  if (Option.exists(existing, ({ state }) => state !== "live")) {
    return BotMessageResult.Skipped({ reason: "retracted" });
  }

  const posted = yield* Effect.transposeMapOption(existing, (replica) =>
    postedMessage(context, key, replica),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isSome(posted)) {
    const { id, ts, contentHash } = posted.value;

    return yield* updateBotMessage({ context, replicaId: id, ts, contentHash, rendering });
  }

  if (!postable) return BotMessageResult.Skipped({ reason: CONNECT_NOT_POSTABLE_CODE });

  const pending = yield* ensureReplica(key);
  const message = yield* slack.postBotMessage({
    token: context.token,
    channelId: context.channelId,
    text: rendering.text,
    blocks: withMirrorMarker(rendering.blocks, context.delivery.id),
    threadTs: Option.getOrUndefined(threadTs),
    unfurl: false,
  });

  yield* db.connectReplica.update({
    where: { id: pending.id },
    data: {
      chatMessageId: message.ts,
      chatAnchorId: Option.getOrElse(threadTs, () => message.ts),
      contentHash: rendering.hash,
      state: "live",
    },
    select: { id: true },
  });

  return BotMessageResult.Posted();
});
