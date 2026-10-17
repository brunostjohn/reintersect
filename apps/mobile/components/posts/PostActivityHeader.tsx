import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { postCounts } from "@reintersect/zero/helpers";
import { View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { usePost } from "@/components/posts/postContext";
import { usePostPresence } from "@/hooks/useRealtimeActivity";

const ReplyCounter = () => {
  const { post } = usePost();
  const { commentCount } = postCounts(post);

  return (
    <View className="min-h-9 shrink-0 flex-row items-center gap-1.5 pl-1">
      {post.topCommenters.length > 0 ? (
        <View className="flex-row items-center">
          {post.topCommenters.map((commenter, index) => (
            <View key={commenter.memberId} className={index > 0 ? "-ml-2" : undefined}>
              <AvatarWrapper memberId={commenter.memberId} className="size-4" />
            </View>
          ))}
        </View>
      ) : null}
      <Text className="text-muted-foreground text-sm tabular-nums">
        {`${commentCount} ${m.circles_high_commenters_replies({ count: commentCount })}`}
      </Text>
    </View>
  );
};

const HereIndicator = ({ count }: { count: number }) => (
  <View className="shrink-0 flex-row items-center gap-1.5" testID="hereIndicator">
    <View className="size-1.5 rounded-full bg-green-500" />
    <Text className="text-muted-foreground text-sm tabular-nums">
      {m.circles_here_count({ count })}
    </Text>
  </View>
);

export const PostActivityHeader = () => {
  const { post } = usePost();
  const presence = usePostPresence(post.id, { viewing: true });

  return (
    <View testID="postRepliesHeader" className="-mb-2 min-h-8 flex-row items-center gap-3 px-4">
      <Text accessibilityRole="header" className="font-semibold text-lg">
        {m.circles_post_activity_heading()}
      </Text>
      <ReplyCounter />
      {presence.viewerCount > 0 ? <HereIndicator count={presence.viewerCount} /> : null}
    </View>
  );
};
