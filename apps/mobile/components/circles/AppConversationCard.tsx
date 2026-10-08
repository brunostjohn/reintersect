import type { JSONContent } from "@tiptap/core";
import type { AppConversation } from "@/components/circles/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { useZero } from "@reintersect/database/zero/react";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Button, Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { Option } from "effect";
import { useRouter } from "expo-router";
import { ArrowRight, CircleCheck } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import {
  AuthorAvatar,
  authorIdentity,
  authorName,
  authorSubtitle,
} from "@/components/posts/AuthorIdentity";
import { ClampedContent, FeedRowHeader, FeedRowTitle } from "@/components/posts/FeedRowParts";
import { usePostMenu } from "@/components/posts/PostBlock";
import { PostReactions } from "@/components/posts/PostReactions";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";

interface AppConversationCardProps {
  conversation: AppConversation;
  slug: string;
}

const ConversationAvatar = ({ conversation }: { conversation: AppConversation }) => {
  const kind = Option.getOrUndefined(
    Option.map(authorIdentity(conversation.author), (identity) => identity.kind),
  );
  if ((kind === undefined || kind === "app") && conversation.appStream) {
    return <AppStreamAvatar stream={conversation.appStream} size={40} />;
  }
  return <AuthorAvatar author={conversation.author} size="lg" />;
};

const usePromote = (postId: string) => {
  const z = useZero();
  const [promoting, setPromoting] = useState(false);

  const promote = () => {
    if (promoting) return;
    setPromoting(true);
    const createdAt = Date.now();
    const result = z.mutate(
      mutators.post.promote({
        postId,
        eventId: createUlid(createdAt),
        createdAt,
        subscriberId: createId(),
      }),
    );
    runMutation(result);
    void result.server.then(
      () => setPromoting(false),
      () => setPromoting(false),
    );
  };

  return { promote, promoting };
};

export const AppConversationCard = ({ conversation, slug }: AppConversationCardProps) => {
  const router = useRouter();
  const myMemberId = useMyMemberId();
  const { promote, promoting } = usePromote(conversation.id);
  const menu = usePostMenu({
    postId: conversation.id,
    teamSlug: slug,
    title: conversation.title as JSONContent,
    isSubscribed: conversation.subscribers?.notificationPreference === "following",
    isUnread: conversation.subscribers?.hasUnreadActivity === true,
    isMine: conversation.authorId === myMemberId,
  });
  const titleText = plainTextFromContent(conversation.title as JSONContent);
  const content = conversation.content as JSONContent;
  const repeatsTitle = plainTextFromContent(content).trim() === titleText.trim();
  const author =
    authorName(conversation.author) || conversation.appStream?.name || m.circles_apps_app_chip();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[author, titleText].filter((part) => part !== "").join(", ")}
      onPress={() => router.push(`/conversation/${conversation.id}`)}
      className="pb-2 active:bg-accent"
    >
      <NativeContextMenu items={menu.items} title={titleText || undefined}>
        <View className="px-4 pt-5 pb-3">
          <FeedRowHeader
            avatar={<ConversationAvatar conversation={conversation} />}
            name={author}
            subtitle={authorSubtitle(conversation.author)}
            timestamp={conversation.lastAppActivityAt ?? conversation.createdAt}
          />
          <FeedRowTitle
            title={titleText}
            unread={conversation.subscribers?.hasUnreadActivity === true}
          />
          {repeatsTitle ? null : <ClampedContent id={conversation.id} content={content} />}
        </View>
      </NativeContextMenu>
      <View className="mx-4 -mt-2 min-h-11 flex-row flex-wrap items-center gap-x-3">
        {conversation.commentCount > 0 ? (
          <Text className="text-footnote text-muted-foreground tabular-nums">
            {m.circles_apps_preview_updates({ count: conversation.commentCount })}
          </Text>
        ) : null}
        <PostReactions postId={conversation.id} reactions={conversation.reactions} />
        <View className="ml-auto">
          {conversation.promotedAt === null ? (
            <Button
              variant="outline"
              size="sm"
              disabled={promoting}
              accessibilityHint={m.circles_apps_discuss_tooltip()}
              onPress={promote}
            >
              <Icon icon={ArrowRight} size={16} tone="label" />
              <Text>{m.circles_apps_discuss_action()}</Text>
            </Button>
          ) : (
            <View className="flex-row items-center gap-1">
              <Icon icon={CircleCheck} size={14} tone="secondary" />
              <Text className="text-footnote text-muted-foreground">
                {m.circles_apps_preview_moved()}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
};
