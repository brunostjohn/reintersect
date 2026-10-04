import type { SnapshotLine } from "$lib/components/chatImport/connect/snapshotLines";
import type { DiscordSnapshotProgress } from "$lib/components/chatImport/discord/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

const PROPOSING_STATUSES: ReadonlyArray<DiscordSnapshotProgress["proposalStatus"]> = [
  "queued",
  "running",
];

const channelsLine = ({ channelCount, forumCount }: DiscordSnapshotProgress): SnapshotLine => {
  if (channelCount === 0 && forumCount === 0) {
    return { key: "channels", status: "pending", text: m.chat_import_snapshot_reading_channels() };
  }

  const channels = m.chat_import_count_channels({ count: channelCount });

  return {
    key: "channels",
    status: "done",
    text:
      forumCount > 0
        ? m.chat_import_discord_connect_snapshot_channels_and_forums({
            channels,
            forums: m.chat_import_discord_connect_count_forums({ count: forumCount }),
          })
        : channels,
  };
};

const peopleLine = ({ personCount }: DiscordSnapshotProgress): SnapshotLine =>
  personCount > 0
    ? { key: "people", status: "done", text: m.chat_import_count_people({ count: personCount }) }
    : { key: "people", status: "pending", text: m.chat_import_snapshot_reading_people() };

const circlesLine = ({
  channelCount,
  forumCount,
  proposalStatus,
}: DiscordSnapshotProgress): SnapshotLine => {
  if (proposalStatus === "completed") {
    return { key: "circles", status: "done", text: m.chat_import_snapshot_circles_ready() };
  }
  if (Array.contains(PROPOSING_STATUSES, proposalStatus)) {
    return {
      key: "circles",
      status: "pending",
      text: m.chat_import_circles_grouping({ count: channelCount + forumCount }),
    };
  }

  return { key: "circles", status: "todo", text: m.chat_import_snapshot_circles_waiting() };
};

export const discordSnapshotLines = (progress: DiscordSnapshotProgress) => [
  channelsLine(progress),
  peopleLine(progress),
  circlesLine(progress),
];
