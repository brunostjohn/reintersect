import type { ArchiveMessage } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import { ArchiveAvatar } from "./ArchiveAvatar";
import { useArchive } from "./archiveContext";
import { archiveAuthorName } from "./archiveGrouping";
import { replySnippet } from "./archiveReplies";
import { useArchiveReplyTarget } from "./useArchiveReplyTarget";

interface ReplyTargetProps {
  reply: ArchiveMessage;
}

const ReplyTarget = ({ reply }: ReplyTargetProps) => {
  const router = useRouter();
  const { provider } = useArchive();
  const name = archiveAuthorName(reply, provider);
  const snippet = replySnippet(reply.plainText);

  return (
    <Pressable
      testID="chatArchiveReplyLine"
      accessibilityRole="link"
      accessibilityLabel={m.chat_archive_reply_to({ name, snippet })}
      onPress={() => router.setParams({ message: reply.id })}
      hitSlop={{ bottom: 8, top: 8 }}
      className="min-w-0 flex-1 flex-row items-center gap-1.5 active:opacity-60"
    >
      <ArchiveAvatar message={reply} name={name} className="size-4" />
      <Text className="shrink-0 font-medium text-caption1 text-foreground/80">{name}</Text>
      <Text className="min-w-0 shrink text-caption1 text-muted-foreground" numberOfLines={1}>
        {snippet}
      </Text>
    </Pressable>
  );
};

interface ReplyLineProps {
  message: ArchiveMessage;
  replyToSourceMessageId: string;
}

const ReplyLine = ({ message, replyToSourceMessageId }: ReplyLineProps) => {
  const { target, missing } = useArchiveReplyTarget({ message, replyToSourceMessageId });

  return (
    <View className="relative mb-1 h-4 flex-row items-center pl-11">
      <View
        className="absolute top-2 left-4 h-3 w-6 rounded-tl-md border-muted-foreground/40 border-t-[1.5px] border-l-[1.5px]"
        style={{ borderCurve: "continuous" }}
      />
      {target ? (
        <ReplyTarget reply={target} />
      ) : (
        <Text className="min-w-0 shrink text-caption1 text-muted-foreground" numberOfLines={1}>
          {missing ? m.chat_archive_reply_missing() : m.chat_archive_reply_pending()}
        </Text>
      )}
    </View>
  );
};

export interface ArchiveReplyLineProps {
  message: ArchiveMessage;
}

export const ArchiveReplyLine = ({ message }: ArchiveReplyLineProps) =>
  message.replyToSourceMessageId === null ? null : (
    <ReplyLine message={message} replyToSourceMessageId={message.replyToSourceMessageId} />
  );
