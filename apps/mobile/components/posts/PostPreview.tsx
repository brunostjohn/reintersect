import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { postCounts } from "@reintersect/zero/helpers";
import { useRouter } from "expo-router";
import { Bell, BellOff, Gavel } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { useCircle } from "@/components/circles/circleContext";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { AuthorAvatar, AuthorChip, hasAuthorQualifier } from "@/components/posts/AuthorIdentity";
import { conversationTitle, isBlankDocument } from "@/components/posts/conversationText";
import { ClampedContent, FeedRowHeader, FeedRowTitle } from "@/components/posts/FeedRowParts";
import { usePostMenu } from "@/components/posts/PostBlock";
import { PostReactions } from "@/components/posts/PostReactions";
import { postPublicLinkSource } from "@/components/posts/postPublicLinkSource";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";

export type FeedPost = NonNullable<
  QueryResultType<typeof queries.hostedBlocks.circleFeed>[number]["post"]
>;

export interface PostPreviewProps {
  post: FeedPost;
  currentActivityId: string | null;
}

const Replies = ({ post, commentCount }: { post: FeedPost; commentCount: number }) => (
  <View className="flex-row items-center gap-1.5">
    {post.topCommenters.length > 0 ? (
      <View className="flex-row items-center">
        {post.topCommenters.map((commenter, index) => (
          <View
            key={commenter.memberId}
            className="rounded-full border-[1.5px] border-background"
            style={{ marginLeft: index === 0 ? 0 : -6 }}
          >
            <AvatarWrapper memberId={commenter.memberId} className="size-[18px]" />
          </View>
        ))}
      </View>
    ) : null}
    <Text className="text-muted-foreground text-sm tabular-nums">
      {commentCount} {m.circles_high_commenters_replies({ count: commentCount })}
    </Text>
  </View>
);

const Indicators = ({ post }: { post: FeedPost }) => {
  const resolved = post.currentDecision != null;
  const preference = post.subscribers?.notificationPreference;
  const explicit = preference === "following" || preference === "muted";

  if (!(resolved || explicit)) return null;

  return (
    <View className="flex-row items-center gap-1 self-start">
      {resolved ? (
        <View
          accessible
          accessibilityLabel={m.circles_post_preview_resolved()}
          className="flex-row items-center rounded-full bg-muted px-2 py-1"
        >
          <Icon icon={Gavel} size={12} />
        </View>
      ) : null}
      {explicit ? (
        <View className="size-6 items-center justify-center">
          <Icon icon={preference === "following" ? Bell : BellOff} size={16} />
        </View>
      ) : null}
    </View>
  );
};

export const PostPreview = ({ post, currentActivityId }: PostPreviewProps) => {
  const router = useRouter();
  const { slug } = useCircle();
  const myMemberId = useMyMemberId();
  const isSubscribed = post.subscribers?.notificationPreference === "following";
  const isUnread = post.subscribers?.hasUnreadActivity === true;
  const { commentCount } = postCounts(post);
  const postMenu = usePostMenu({
    currentActivityId,
    isMine: post.authorId === myMemberId,
    isSubscribed,
    isUnread,
    postId: post.id,
    publicLink: { source: postPublicLinkSource(post), entry: "feed_menu" },
    teamSlug: slug,
    title: post.title as JSONContent,
  });
  const title = conversationTitle(post);
  const body = isBlankDocument(post.content) ? null : (post.content as JSONContent);
  const authorName = post.author?.displayName ?? memberDisplayName(post.author?.member?.user);
  const accessibilityLabel = [
    authorName,
    ...(title.origin === "machine" ? [m.circle_chat_machine_written()] : []),
    title.text,
    ...(isUnread ? [m.notifications_filter_unread()] : []),
  ].join(", ");

  return (
    <Pressable
      onPress={guardMenuPress(() => router.push(`/conversation/${post.id}`))}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="pb-2 active:bg-accent"
    >
      <NativeContextMenu items={postMenu.items} title={title.text}>
        <View className="px-4 pt-5 pb-3">
          <FeedRowHeader
            avatar={<AuthorAvatar author={post.author} size="feed" />}
            name={authorName}
            chip={hasAuthorQualifier(post.author) ? <AuthorChip author={post.author} /> : undefined}
            subtitle={post.author?.member?.subtitle}
            timestamp={post.createdAt}
            trailing={<Indicators post={post} />}
          />
          <FeedRowTitle
            title={title.text}
            unread={isUnread}
            byMachine={title.origin === "machine"}
          />
          <ClampedContent
            id={post.id}
            content={body}
            decision={post.currentDecision}
            blocks={post.integrationBlocks}
            mirrors={post.integrationBlockMirrors}
          />
        </View>
      </NativeContextMenu>
      <View
        className={cn(
          "mx-4 min-h-11 flex-row flex-wrap items-center gap-x-2.5",
          body || post.currentDecision ? "mt-3" : "-mt-2",
        )}
      >
        {commentCount > 0 ? <Replies post={post} commentCount={commentCount} /> : null}
        {commentCount > 0 && post.reactions.length > 0 ? (
          <View className="h-4 w-px bg-border" />
        ) : null}
        <PostReactions postId={post.id} teamId={post.teamId} reactions={post.reactions} />
      </View>
    </Pressable>
  );
};
