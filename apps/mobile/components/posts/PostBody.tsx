import type { JSONContent } from "@tiptap/core";
import { View } from "react-native";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { PostImportOrigin } from "@/components/chatArchive/PostImportOrigin";
import { usePost } from "@/components/posts/postContext";
import { TextReactionBody } from "@/components/textReactions/TextReactionBody";

const POST_BODY_INSET_PX = 32;

export const PostBody = () => {
  const { post, threadBlocks } = usePost();

  return (
    <View className="px-4">
      <View testID="postContent">
        <BlockRow
          inset={POST_BODY_INSET_PX}
          blocks={threadBlocks?.integrationBlocks}
          mirrors={threadBlocks?.integrationBlockMirrors}
        >
          <TextReactionBody
            content={post.content as JSONContent}
            reactions={post.reactions}
            textClassName="text-[17px] leading-[25px]"
          />
        </BlockRow>
      </View>
      {post.team ? <PostImportOrigin postId={post.id} circleSlug={post.team.slug} /> : null}
    </View>
  );
};
