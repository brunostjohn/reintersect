import type { ReactElement } from "react";
import type { ArchiveMessage } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries, SLACK_THREAD_REPLY_LIMIT } from "@reintersect/zero";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";
import { useArchive } from "./archiveContext";
import { formatReplySummary } from "./archiveGrouping";
import { ArchiveMessageIndex } from "./archiveMessageIndex";

type RenderReply = (reply: ArchiveMessage, previous: ArchiveMessage | undefined) => ReactElement;

interface ReplyListProps {
  message: ArchiveMessage;
  renderReply: RenderReply;
}

interface ReplyNoteProps {
  text: string;
}

const ReplyNote = ({ text }: ReplyNoteProps) => (
  <Text className="py-1 pl-3 text-footnote text-muted-foreground">{text}</Text>
);

const ReplyList = ({ message, renderReply }: ReplyListProps) => {
  const { circleSlug, provider } = useArchive();
  const [replies, details] = useQuery(
    queries.chatArchive.thread({
      circleSlug,
      provider,
      sourceChannelId: message.sourceChannelId,
      sourceThreadId: message.sourceThreadId ?? message.sourceMessageId,
    }),
  );

  if (details.type === "error") return <ReplyNote text={m.chat_archive_replies_error()} />;
  if (replies.length === 0 && details.type === "unknown") {
    return <ReplyNote text={m.chat_archive_replies_loading({ count: message.replyCount })} />;
  }
  if (replies.length === 0) return <ReplyNote text={m.chat_archive_replies_none({ provider })} />;

  return (
    <ArchiveMessageIndex rows={replies}>
      {replies.map((reply, index) => renderReply(reply, replies[index - 1]))}
      {message.replyCount > SLACK_THREAD_REPLY_LIMIT ? (
        <ReplyNote text={m.chat_archive_replies_limit({ limit: SLACK_THREAD_REPLY_LIMIT })} />
      ) : null}
    </ArchiveMessageIndex>
  );
};

export interface ArchiveThreadRepliesProps {
  message: ArchiveMessage;
  renderReply: RenderReply;
}

export const ArchiveThreadReplies = ({ message, renderReply }: ArchiveThreadRepliesProps) => {
  const { isExpanded, toggleExpanded } = useArchive();
  const expanded = isExpanded(message.id);

  return (
    <View className="mt-1">
      <Pressable
        testID="chatArchiveThreadToggle"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => {
          haptics.select();
          toggleExpanded(message.id);
        }}
        hitSlop={{ bottom: 6, top: 6 }}
        className="min-h-8 flex-row items-center gap-1.5 self-start active:opacity-60"
      >
        <Icon icon={expanded ? ChevronDown : ChevronRight} size={14} tone="secondary" />
        <Text className="font-medium text-footnote text-muted-foreground tabular-nums">
          {formatReplySummary(message, Date.now())}
        </Text>
      </Pressable>
      {expanded ? (
        <View className="mt-1 flex-row">
          <View className="w-0.5 rounded-full bg-border" />
          <View className="min-w-0 flex-1 pb-1">
            <ReplyList message={message} renderReply={renderReply} />
          </View>
        </View>
      ) : null}
    </View>
  );
};
