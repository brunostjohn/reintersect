import type { JSONContent } from "@tiptap/core";
import type { ArchiveMessage } from "./types";
import { m } from "@reintersect/copy/messages";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { ArrowRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { formatArchiveTime } from "./archiveGrouping";

interface ArchiveMessageBodyProps {
  message: ArchiveMessage;
}

export const ArchiveMessageBody = ({ message }: ArchiveMessageBodyProps) => {
  if (message.content) {
    return <TiptapContent content={message.content as JSONContent} textClassName="text-body" />;
  }
  if (message.plainText.length === 0) return null;
  return <Text className="text-body">{message.plainText}</Text>;
};

interface ArchiveMessageHeaderProps {
  message: ArchiveMessage;
  name: string;
  showChannel: boolean;
}

export const ArchiveMessageHeader = ({ message, name, showChannel }: ArchiveMessageHeaderProps) => (
  <View className="flex-row items-baseline gap-1.5">
    <Text className="shrink font-semibold text-subhead" numberOfLines={1}>
      {name}
    </Text>
    <Text className="text-footnote text-muted-foreground tabular-nums">
      {formatArchiveTime(message.createdAt)}
    </Text>
    {showChannel ? (
      <Text className="shrink text-footnote text-muted-foreground" numberOfLines={1}>
        {m.palette_row_slack_channel({ channel: message.sourceChannelName })}
      </Text>
    ) : null}
  </View>
);

interface ArchiveThreadTitleProps {
  title: string;
  onOpen: (() => void) | null;
}

export const ArchiveThreadTitle = ({ title, onOpen }: ArchiveThreadTitleProps) =>
  onOpen ? (
    <Pressable
      testID="chatArchiveThreadTitle"
      accessibilityRole="link"
      onPress={onOpen}
      className="mt-0.5 self-start active:opacity-60"
    >
      <Text className="font-semibold text-title3 underline">
        {title} <Icon icon={ArrowRight} size={16} tone="label" />
      </Text>
    </Pressable>
  ) : (
    <Text className="mt-0.5 font-semibold text-title3">{title}</Text>
  );

interface ArchiveOpenConversationProps {
  onOpen: () => void;
}

export const ArchiveOpenConversation = ({ onOpen }: ArchiveOpenConversationProps) => (
  <Pressable
    testID="chatArchiveOpenConversation"
    accessibilityRole="link"
    onPress={onOpen}
    hitSlop={{ bottom: 6, top: 6 }}
    className="mt-1 min-h-8 flex-row items-center gap-1 self-start active:opacity-60"
  >
    <Text className="font-medium text-footnote text-foreground underline">
      {m.chat_archive_open_conversation()}
    </Text>
    <Icon icon={ArrowRight} size={14} tone="label" />
  </Pressable>
);
