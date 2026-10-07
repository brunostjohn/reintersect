import type { SnapshotChannel } from "@reintersect/chat-import";
import type {
  DceArchiveChannel,
  DceArchiveThread,
  DceFileSummary,
  DcePlacedSummary,
} from "./types.ts";
import { Array, Option, Order, pipe, Record } from "effect";
import { SNOWFLAKE_ORDER } from "#snowflake";
import { newestOf } from "./summary.ts";

const THREAD_ORDER = Order.mapInput(SNOWFLAKE_ORDER, (thread: DceArchiveThread) => thread.id);

const CHANNEL_ORDER = Order.mapInput(
  SNOWFLAKE_ORDER,
  (channel: DceArchiveChannel) => channel.snapshot.sourceChannelId,
);

const fileTotals = (summaries: ReadonlyArray<DceFileSummary>) => ({
  entryNames: Array.sort(
    Array.map(summaries, (summary) => summary.entryName),
    Order.string,
  ),
  messageCount: Array.reduce(summaries, 0, (total, summary) => total + summary.messageCount),
  newestMessageMs: newestOf(Array.map(summaries, (summary) => summary.newestMessageMs)),
});

const archiveThreads = (threadFiles: ReadonlyArray<DcePlacedSummary>) =>
  pipe(
    Array.filterMap(threadFiles, ({ info, summary }) =>
      Option.map(Option.fromNullable(info.thread), (thread) => ({ thread, summary })),
    ),
    Array.groupBy(({ thread }) => thread.id),
    Record.values,
    Array.map(
      (files): DceArchiveThread => ({
        ...Array.headNonEmpty(files).thread,
        ...fileTotals(Array.map(files, ({ summary }) => summary)),
        humanAuthorIds: pipe(
          Array.flatMap(files, ({ summary }) => summary.humanAuthorIds),
          Array.dedupe,
          Array.sort(SNOWFLAKE_ORDER),
        ),
      }),
    ),
    Array.sort(THREAD_ORDER),
  );

const parentChannel = (group: Array.NonEmptyReadonlyArray<DcePlacedSummary>): DceArchiveChannel => {
  const [threadFiles, own] = Array.partition(group, ({ info }) => info.thread === null);
  const base = Option.getOrElse(Array.head(own), () => Array.headNonEmpty(group)).info.snapshot;
  const members = pipe(
    Array.flatMap(group, ({ summary }) => summary.humanAuthorIds),
    Array.dedupe,
    Array.sort(SNOWFLAKE_ORDER),
  );

  return {
    snapshot: { ...base, memberSourceIds: members, memberCount: members.length },
    threads: archiveThreads(threadFiles),
    ...fileTotals(Array.map(own, ({ summary }) => summary)),
  };
};

const isGeneralCandidate = (snapshot: SnapshotChannel) =>
  snapshot.kind === "text" && snapshot.name.toLowerCase() === "general";

const markGeneral = (channels: ReadonlyArray<DceArchiveChannel>) => {
  const generalId = Option.map(
    Array.findFirst(channels, (channel) => isGeneralCandidate(channel.snapshot)),
    (channel) => channel.snapshot.sourceChannelId,
  );

  return Array.map(channels, (channel) =>
    Option.contains(generalId, channel.snapshot.sourceChannelId)
      ? { ...channel, snapshot: { ...channel.snapshot, isGeneral: true } }
      : channel,
  );
};

export const assembleChannels = (placed: ReadonlyArray<DcePlacedSummary>) =>
  pipe(
    Array.groupBy(placed, ({ info }) => info.snapshot.sourceChannelId),
    Record.values,
    Array.map(parentChannel),
    Array.sort(CHANNEL_ORDER),
    markGeneral,
  );
