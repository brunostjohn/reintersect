export interface MergeablePost {
  readonly mergedIntoPostId: string | null;
}

export const mergedConversationTarget = (postId: string, post: MergeablePost | undefined) => {
  const target = post?.mergedIntoPostId ?? null;

  return target === null || target === postId ? undefined : target;
};
