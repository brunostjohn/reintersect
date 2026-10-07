import type { DiscordMessage, DiscordThread } from "@reintersect/effect/services";
import type { ChannelActivityEvidence } from "#chatImport/activityEvidence";
import type { SnapshotChannelRow } from "#chatImport/channels";
import { snowflakeToMs } from "@reintersect/discord-export";
import { isPrivateThreadKind, PRIVATE_THREAD_KIND } from "@reintersect/zero/chatImport/privacy";
import { Array, HashSet, Option, pipe } from "effect";
import { summarizeActivity } from "#chatImport/activityEvidence";
import { discordChannelKind } from "#chatImport/discord/snapshot/channels";
import { sampleClass } from "#chatImport/discord/snapshot/messages";

export const isPrivateThread = ({ type }: Pick<DiscordThread, "type">) =>
  Option.exists(discordChannelKind(type), isPrivateThreadKind);

interface PrivateThreadSnapshotOptions {
  readonly thread: DiscordThread;
  readonly sample: Option.Option<ReadonlyArray<DiscordMessage>>;
  readonly humans: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

const participants = ({ thread, sample, humans }: PrivateThreadSnapshotOptions) =>
  pipe(
    [
      ...Option.toArray(thread.ownerId),
      ...Array.filterMap(
        Option.getOrElse(sample, () => []),
        (message) => Option.liftPredicate(message.author.id, () => sampleClass(message) === "keep"),
      ),
    ],
    Array.filter((sourceUserId) => HashSet.has(humans, sourceUserId)),
    Array.dedupe,
  );

export const privateThreadSnapshot = (options: PrivateThreadSnapshotOptions) => {
  const { thread, sample, windowStartMs } = options;
  const memberSourceIds = participants(options);
  const summary = summarizeActivity(
    Array.filterMap(
      Option.getOrElse(sample, () => []),
      (message) =>
        Option.map(
          Option.liftPredicate(sampleClass(message), (kind) => kind !== "noise"),
          (kind) => ({
            sourceChannelId: thread.id,
            atMs: snowflakeToMs(message.id),
            isBot: kind === "bot",
            authorId: Option.some(message.author.id),
            botName: Option.none<string>(),
          }),
        ),
    ),
    windowStartMs,
  );

  return {
    channel: {
      sourceChannelId: thread.id,
      name: Option.getOrElse(thread.name, () => thread.id),
      topic: "",
      purpose: "",
      memberCount: Array.isNonEmptyReadonlyArray(memberSourceIds) ? memberSourceIds.length : null,
      memberSourceIds,
      membersUnknown: Array.isEmptyReadonlyArray(memberSourceIds),
      isArchived: false,
      isPrivate: true,
      isGeneral: false,
      createdAt: new Date(snowflakeToMs(thread.id)),
      kind: PRIVATE_THREAD_KIND,
      categoryName: null,
      sourceParentId: Option.getOrNull(thread.parentId),
    } satisfies SnapshotChannelRow,
    evidence: {
      sourceChannelId: thread.id,
      ...summary,
      recentMessageCount: summary.sampledMessageCount,
      coveredSince: new Date(windowStartMs),
    } satisfies ChannelActivityEvidence,
  };
};
