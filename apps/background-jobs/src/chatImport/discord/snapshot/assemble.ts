import type { DiscordGuild } from "@reintersect/effect/services";
import type { DiscordGuildRead } from "#chatImport/discord/snapshot/types";
import { discordEmojiUrl } from "@reintersect/effect/services";
import { Array, HashMap, HashSet, Option, pipe, Record } from "effect";
import { channelAuthors, channelEvidence } from "#chatImport/discord/snapshot/activity";
import {
  categoryNames,
  channelAccess,
  generalChannelId,
  importedChannels,
  toSnapshotChannel,
} from "#chatImport/discord/snapshot/channels";
import { snapshotPeople } from "#chatImport/discord/snapshot/people";
import {
  isPrivateThread,
  privateThreadSnapshot,
} from "#chatImport/discord/snapshot/privateThreads";
import { guildPermissions, viewerOf } from "#chatImport/discord/snapshot/visibility";

interface EmojiManifestOptions {
  readonly guild: Pick<DiscordGuild, "emojis">;
  readonly cdnBaseUrl: string;
}

export const emojiManifest = ({ guild, cdnBaseUrl }: EmojiManifestOptions) =>
  Record.fromEntries(
    Array.filterMap(guild.emojis, ({ id, name, animated }) =>
      Option.map(
        name,
        (emojiName) => [emojiName, discordEmojiUrl({ cdnBaseUrl, id, animated })] as const,
      ),
    ),
  );

interface AssembleSnapshotOptions {
  readonly read: DiscordGuildRead;
  readonly cdnBaseUrl: string;
}

export const assembleSnapshot = ({ read, cdnBaseUrl }: AssembleSnapshotOptions) => {
  const { guild, channels, threads, members, samples, windowStartMs } = read;
  const permissions = guildPermissions(guild);
  const imported = importedChannels(channels);
  const categories = categoryNames(channels);
  const generalId = generalChannelId({ guild, channels: imported });
  const people = snapshotPeople({
    guild: permissions,
    members,
    sampled: Array.flatten(Array.fromIterable(HashMap.values(samples))),
    cdnBaseUrl,
  });
  const humans = HashSet.fromIterable(
    Array.filterMap(people, ({ sourceUserId, isBot }) =>
      Option.liftPredicate(sourceUserId, () => !isBot),
    ),
  );
  const viewers = Option.map(members, (listed) =>
    Array.filterMap(listed, (member) =>
      Option.liftPredicate(viewerOf(member), () => !(member.user.bot || member.user.system)),
    ),
  );
  const [sharedThreads, privateThreads] = Array.partition(threads, isPrivateThread);
  const threadsByParent = Array.groupBy(sharedThreads, ({ parentId }) =>
    Option.getOrElse(parentId, () => ""),
  );
  const privateThreadRows = Array.map(privateThreads, (thread) =>
    privateThreadSnapshot({
      thread,
      sample: HashMap.get(samples, thread.id),
      humans,
      windowStartMs,
    }),
  );
  const rows = Array.map(imported, (channel) => {
    const sample = HashMap.get(samples, channel.channel.id);
    const channelThreads = Option.getOrElse(
      Record.get(threadsByParent, channel.channel.id),
      () => [],
    );
    const authors = pipe(
      channelAuthors({
        page: Option.getOrElse(sample, () => []),
        threads: channelThreads,
        windowStartMs,
      }),
      Array.filter((authorId) => HashSet.has(humans, authorId)),
    );

    return {
      channel: toSnapshotChannel({
        imported: channel,
        categories,
        generalId,
        access: channelAccess({
          guild: permissions,
          channel: channel.channel,
          viewers,
          authors,
        }),
      }),
      evidence: channelEvidence({
        channel: channel.channel,
        kind: channel.kind,
        sample,
        threads: channelThreads,
        windowStartMs,
      }),
    };
  });

  return {
    channels: Array.map([...rows, ...privateThreadRows], ({ channel }) => channel),
    evidence: Array.map([...rows, ...privateThreadRows], ({ evidence }) => evidence),
    people,
    emojiManifest: emojiManifest({ guild, cdnBaseUrl }),
  };
};
