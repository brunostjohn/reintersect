import type { ArchiveChannel } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { View } from "react-native";
import { ChatArchiveEntry } from "./ChatArchiveEntry";
import { useChatImportFlags } from "./useChatImportFlags";

export interface ChatArchiveHeaderEntryProps {
  slug: string;
}

export const ChatArchiveHeaderEntry = ({ slug }: ChatArchiveHeaderEntryProps) => {
  const flags = useChatImportFlags();
  const [slackChannels] = useQuery(
    flags.slack && queries.chatArchive.circleChannels({ circleSlug: slug, provider: "slack" }),
  );
  const [discordChannels] = useQuery(
    flags.discord && queries.chatArchive.circleChannels({ circleSlug: slug, provider: "discord" }),
  );
  const archived = (channels: ReadonlyArray<ArchiveChannel> | undefined) =>
    Array.some(channels ?? [], (channel) => channel.messagesImported > 0);

  if (!(archived(slackChannels) || archived(discordChannels))) return null;

  return (
    <View testID="circleChatArchiveEntries" className="flex-row flex-wrap gap-x-4">
      <ChatArchiveEntry slug={slug} provider="slack" channels={slackChannels ?? []} />
      <ChatArchiveEntry slug={slug} provider="discord" channels={discordChannels ?? []} />
    </View>
  );
};
