import type { PaneOpening as PaneOpeningRow } from "./paneRows";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { CHAT_SIZE } from "@/components/chat/model/chatSize";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { ChatActorChip } from "@/components/chat/rows/ChatActorChip";
import { ChatTime } from "@/components/chat/rows/ChatTime";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { PostReactions } from "@/components/posts/PostReactions";
import { useOptionalPost, useOptionalThreadBlocks } from "@/components/posts/postContext";

const AVATAR_SIZE = 32;
const BODY_TEXT_CLASS = "font-sans text-sm text-foreground leading-[21px]";

export interface PaneOpeningProps {
  opening: PaneOpeningRow;
}

export const PaneOpening = ({ opening }: PaneOpeningProps) => {
  const writable = useCircleWritable();
  const post = useOptionalPost();
  const threadBlocks = useOptionalThreadBlocks();
  const reactable =
    post !== undefined && post.id === opening.postId && (post.reactions.length > 0 || writable);

  return (
    <View className="flex-row gap-3 px-4 pt-3 pb-1" testID={`paneOpening-${opening.postId}`}>
      <View className="w-8 shrink-0">
        <ChatActorAvatar identity={opening.author.identity} size={AVATAR_SIZE} presence />
      </View>
      <View className="min-w-0 flex-1">
        <View className="min-h-5 min-w-0 flex-row items-center gap-2">
          <Text numberOfLines={1} className="min-w-0 shrink font-semibold text-sm leading-5">
            {opening.author.name}
          </Text>
          <ChatActorChip identity={opening.author.identity} />
          <ChatTime at={opening.createdAt} />
        </View>
        <BlockRow
          inset={CHAT_SIZE.gutter}
          blocks={threadBlocks?.integrationBlocks}
          mirrors={threadBlocks?.integrationBlockMirrors}
        >
          <TiptapContent content={opening.content} textClassName={BODY_TEXT_CLASS} />
        </BlockRow>
        {reactable ? (
          <View className="mt-1.5 min-h-7 justify-center" testID="paneOpeningReactions">
            <PostReactions
              postId={post.id}
              teamId={post.teamId}
              reactions={post.reactions}
              withAddButton={writable}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
};
