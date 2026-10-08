import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Pressable } from "react-native";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { useChatImportFlags } from "./useChatImportFlags";
import { useOpenChatArchive } from "./useOpenChatArchive";

export interface PostImportOriginProps {
  postId: string;
  circleSlug: string;
}

export const PostImportOrigin = ({ postId, circleSlug }: PostImportOriginProps) => {
  const openArchive = useOpenChatArchive();
  const flags = useChatImportFlags();
  const [origin] = useQuery(flags.any && queries.chatArchive.originForPost({ postId }));

  if (!origin) return null;

  const { provider } = origin;

  return (
    <Pressable
      testID="postImportOrigin"
      accessibilityRole="link"
      onPress={() =>
        openArchive({ messageId: origin.id, provider, slug: circleSlug, source: "post_marker" })
      }
      className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-60"
    >
      <BrandLogo name={provider} size={14} tone="secondary" />
      <Text className="shrink text-footnote text-muted-foreground" numberOfLines={1}>
        {m.chat_archive_origin_line({ channel: origin.sourceChannelName, provider })}
      </Text>
      <Text className="text-footnote text-muted-foreground/60">·</Text>
      <Text className="shrink-0 font-medium text-footnote text-foreground/80">
        {m.chat_archive_origin_view()}
      </Text>
    </Pressable>
  );
};
