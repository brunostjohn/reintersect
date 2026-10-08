import type { JSONContent } from "@tiptap/core";
import { View } from "react-native";
import { PostImportOrigin } from "@/components/chatArchive/PostImportOrigin";
import { usePost } from "@/components/posts/postContext";
import { TextReactionBody } from "@/components/textReactions/TextReactionBody";

export const PostBody = () => {
  const { post } = usePost();

  return (
    <View className="px-4">
      <View testID="postContent">
        <TextReactionBody
          content={post.content as JSONContent}
          reactions={post.reactions}
          textClassName="text-[17px] leading-[25px]"
        />
      </View>
      {post.team ? <PostImportOrigin postId={post.id} circleSlug={post.team.slug} /> : null}
    </View>
  );
};
