import type { PublicLinkSource } from "@reintersect/effect/publicLinks";

export interface PublicLinkPost {
  readonly id: string;
  readonly teamId: string;
  readonly commentCount: number;
  readonly appStreamId: string | null;
  readonly author?: { readonly kind: string } | null;
}

export const postPublicLinkSource = (post: PublicLinkPost) =>
  ({
    kind: "post",
    postId: post.id,
    teamId: post.teamId,
    replyCount: post.commentCount,
    unsupported:
      post.appStreamId !== null || post.author?.kind === "app" || post.author?.kind === "agent",
  }) satisfies PublicLinkSource;
