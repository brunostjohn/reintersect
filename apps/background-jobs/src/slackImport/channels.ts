import type { SnapshotChannel } from "@reintersect/slack-export";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { SLACK_SNAPSHOT_WRITE_CONCURRENCY } from "#slackImport/constants";

interface UpsertSnapshotChannelsOptions {
  readonly importId: string;
  readonly channels: ReadonlyArray<SnapshotChannel>;
}

const channelFlags = (channel: SnapshotChannel) => ({
  name: channel.name,
  isArchived: channel.isArchived,
  isPrivate: channel.isPrivate,
  isGeneral: channel.isGeneral,
});

export const upsertSnapshotChannels = Effect.fn("slackImport.upsertSnapshotChannels")(function* ({
  importId,
  channels,
}: UpsertSnapshotChannelsOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupeWith(
    channels,
    (left, right) => left.slackChannelId === right.slackChannelId,
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.channel_count": unique.length,
  });
  yield* Effect.forEach(
    unique,
    (channel) =>
      db.slackImportChannel.upsert({
        where: {
          importId_slackChannelId: { importId, slackChannelId: channel.slackChannelId },
        },
        create: {
          importId,
          slackChannelId: channel.slackChannelId,
          topic: channel.topic,
          purpose: channel.purpose,
          memberCount: channel.memberCount,
          memberSlackIds: [...channel.memberSlackIds],
          slackCreatedAt: channel.createdAt,
          ...channelFlags(channel),
        },
        update: {
          topic: channel.topic || undefined,
          purpose: channel.purpose || undefined,
          memberCount: channel.memberCount ?? undefined,
          memberSlackIds: Array.isNonEmptyReadonlyArray(channel.memberSlackIds)
            ? [...channel.memberSlackIds]
            : undefined,
          slackCreatedAt: channel.createdAt ?? undefined,
          ...channelFlags(channel),
        },
      }),
    { concurrency: SLACK_SNAPSHOT_WRITE_CONCURRENCY, discard: true },
  );

  return unique.length;
});
