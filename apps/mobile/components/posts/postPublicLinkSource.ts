import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { PostCountsSource } from "@reintersect/zero/helpers";
import { postCounts } from "@reintersect/zero/helpers";

export interface PublicLinkPost extends PostCountsSource {
  readonly id: string;
  readonly teamId: string;
  readonly appStreamId: string | null;
  readonly author?: { readonly kind: string } | null;
}

export const postPublicLinkSource = (post: PublicLinkPost) =>
  ({
    kind: "post",
    postId: post.id,
    teamId: post.teamId,
    replyCount: postCounts(post).commentCount,
    unsupported:
      post.appStreamId !== null || post.author?.kind === "app" || post.author?.kind === "agent",
  }) satisfies PublicLinkSource;
