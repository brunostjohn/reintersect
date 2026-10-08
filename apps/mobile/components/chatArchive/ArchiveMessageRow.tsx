import type { ArchiveMessage } from "./types";
import { cn } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { ArchiveGutter } from "./ArchiveAvatar";
import { ArchiveDayDivider } from "./ArchiveDayDivider";
import { ArchiveFileCard } from "./ArchiveFileCard";
import {
  ArchiveMessageBody,
  ArchiveMessageHeader,
  ArchiveOpenConversation,
  ArchiveThreadTitle,
} from "./ArchiveMessageParts";
import { ArchivePulse } from "./ArchivePulse";
import { ArchiveReactions } from "./ArchiveReactions";
import { ArchiveReplyLine } from "./ArchiveReplyLine";
import { ArchiveThreadReplies } from "./ArchiveThreadReplies";
import { useArchive } from "./archiveContext";
import { archiveAuthorName, continuesArchiveGroup, startsArchiveDay } from "./archiveGrouping";

const ROW_PULSE_INSET = { bottom: -4, left: 8, right: 8, top: 4 };

export interface ArchiveMessageRowProps {
  message: ArchiveMessage;
  previous: ArchiveMessage | undefined;
  highlighted?: boolean;
  variant?: "feed" | "reply";
}

export const ArchiveMessageRow = ({
  message,
  previous,
  highlighted = false,
  variant = "feed",
}: ArchiveMessageRowProps) => {
  const router = useRouter();
  const { provider, showChannel } = useArchive();
  const feed = variant === "feed";
  const startsDay = feed && startsArchiveDay({ message, previous });
  const grouped =
    !startsDay &&
    message.replyToSourceMessageId === null &&
    continuesArchiveGroup({ message, previous });
  const name = archiveAuthorName(message, provider);
  const title = message.kind === "threadParent" ? message.threadTitle?.trim() : undefined;
  const { postId } = message;
  const openConversation = postId ? () => router.push(`/conversation/${postId}`) : null;
  const hasThread = feed && message.kind === "threadParent" && message.replyCount > 0;

  return (
    <View testID="chatArchiveMessage">
      {startsDay ? (
        <ArchiveDayDivider createdAt={message.createdAt} highlighted={highlighted} />
      ) : null}
      <View className={cn("pb-0.5", feed ? "px-4" : "pl-3", grouped ? "pt-0.5" : "pt-3")}>
        <ArchivePulse active={highlighted && !startsDay} radius={12} inset={ROW_PULSE_INSET} />
        <ArchiveReplyLine message={message} />
        <View className="flex-row gap-3">
          <ArchiveGutter grouped={grouped} message={message} name={name} />
          <View className="min-w-0 flex-1">
            {grouped ? null : (
              <ArchiveMessageHeader
                message={message}
                name={name}
                showChannel={feed && showChannel}
              />
            )}
            {title ? <ArchiveThreadTitle title={title} onOpen={openConversation} /> : null}
            <ArchiveMessageBody message={message} />
            {message.files.map((file) => (
              <ArchiveFileCard key={file.id} file={file} />
            ))}
            <ArchiveReactions reactions={message.reactions} />
            {openConversation && !title ? (
              <ArchiveOpenConversation onOpen={openConversation} />
            ) : null}
            {hasThread ? (
              <ArchiveThreadReplies
                message={message}
                renderReply={(reply, previousReply) => (
                  <ArchiveMessageRow
                    key={reply.id}
                    message={reply}
                    previous={previousReply}
                    variant="reply"
                  />
                )}
              />
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
};
