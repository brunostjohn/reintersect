import type { ArchiveChannel, ChatArchiveProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { ChevronRight } from "lucide-react-native";
import { Pressable } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Icon } from "@/components/native/Icon";
import { useOpenChatArchive } from "./useOpenChatArchive";

export interface ChatArchiveEntryProps {
  slug: string;
  provider: ChatArchiveProvider;
  channels: ReadonlyArray<Pick<ArchiveChannel, "messagesImported">>;
}

export const ChatArchiveEntry = ({ slug, provider, channels }: ChatArchiveEntryProps) => {
  const openArchive = useOpenChatArchive();
  const messageCount = Array.reduce(
    channels,
    0,
    (total, channel) => total + channel.messagesImported,
  );

  if (messageCount === 0) return null;

  const label = [
    m.chat_archive_entry_title({ provider }),
    m.chat_archive_entry_messages({ count: messageCount }),
  ].join(" · ");

  return (
    <Pressable
      testID={`circleChatArchiveEntry-${provider}`}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => openArchive({ provider, slug, source: "circle_entry" })}
      className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-60"
    >
      <BrandLogo name={provider} size={14} tone="secondary" />
      <Text className="shrink text-muted-foreground text-subhead tabular-nums" numberOfLines={1}>
        {label}
      </Text>
      <Icon icon={ChevronRight} size={14} tone="tertiary" />
    </Pressable>
  );
};
