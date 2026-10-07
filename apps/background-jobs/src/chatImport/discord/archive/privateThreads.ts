import type { ImportWindow } from "@reintersect/chat-import";
import type { DceArchiveChannel, DceArchiveThread } from "@reintersect/discord-export";
import type { ChannelActivityEvidence } from "#chatImport/activityEvidence";
import type { SnapshotChannelRow } from "#chatImport/channels";
import { snowflakeToMs } from "@reintersect/discord-export";
import { PRIVATE_THREAD_KIND } from "@reintersect/zero/chatImport/privacy";
import { Array, HashMap, Option } from "effect";

export const withoutPrivateThreads = (channel: DceArchiveChannel): DceArchiveChannel => ({
  ...channel,
  threads: Array.filter(channel.threads, ({ isPrivate }) => !isPrivate),
});

const privateThreadsOf = (channel: DceArchiveChannel) =>
  Array.filter(channel.threads, ({ isPrivate }) => isPrivate);

const threadSource = (parent: DceArchiveChannel, thread: DceArchiveThread): DceArchiveChannel => ({
  ...parent,
  entryNames: [],
  threads: [thread],
  messageCount: thread.messageCount,
  newestMessageMs: thread.newestMessageMs,
});

export const archiveSources = (channels: ReadonlyArray<DceArchiveChannel>) =>
  HashMap.fromIterable(
    Array.flatMap(channels, (channel) => [
      [channel.snapshot.sourceChannelId, withoutPrivateThreads(channel)] as const,
      ...Array.map(
        privateThreadsOf(channel),
        (thread) => [thread.id, threadSource(channel, thread)] as const,
      ),
    ]),
  );

interface PrivateThreadSnapshotOptions {
  readonly parent: DceArchiveChannel;
  readonly thread: DceArchiveThread;
  readonly window: ImportWindow;
}

const privateThreadSnapshot = ({ parent, thread, window }: PrivateThreadSnapshotOptions) => ({
  row: {
    sourceChannelId: thread.id,
    name: thread.name,
    topic: "",
    purpose: "",
    memberCount: Array.isNonEmptyReadonlyArray(thread.humanAuthorIds)
      ? thread.humanAuthorIds.length
      : null,
    memberSourceIds: thread.humanAuthorIds,
    membersUnknown: Array.isEmptyReadonlyArray(thread.humanAuthorIds),
    isArchived: false,
    isPrivate: true,
    isGeneral: false,
    createdAt: new Date(snowflakeToMs(thread.id)),
    kind: PRIVATE_THREAD_KIND,
    categoryName: null,
    sourceParentId: parent.snapshot.sourceChannelId,
  } satisfies SnapshotChannelRow,
  evidence: {
    sourceChannelId: thread.id,
    recentMessageCount: thread.messageCount,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: thread.humanAuthorIds.length,
    botNames: [],
    newestMessageAt: Option.map(Option.fromNullable(thread.newestMessageMs), (ms) => new Date(ms)),
    coveredSince: new Date(window.startMs),
  } satisfies ChannelActivityEvidence,
});

export const privateThreadSnapshots = (
  channels: ReadonlyArray<DceArchiveChannel>,
  window: ImportWindow,
) =>
  Array.flatMap(channels, (parent) =>
    Array.map(privateThreadsOf(parent), (thread) =>
      privateThreadSnapshot({ parent, thread, window }),
    ),
  );
