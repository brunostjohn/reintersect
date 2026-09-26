import {
  referenceContextsByKey,
  setReferenceHost,
  useReferenceHost,
} from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const POST_REFERENCE_HOST_KEY = "post";

export const providePostReferenceHost = (postId: () => string) => {
  const rows = useZeroQuery(() => queries.referenceContexts.forPost({ postId: postId() }));
  const contexts = $derived(referenceContextsByKey(rows.current ?? []));

  setReferenceHost(() => ({
    postId: postId(),
    hostKey: POST_REFERENCE_HOST_KEY,
    contexts: () => contexts,
  }));
};

export const provideReplyReferenceHost = (commentId: () => string) => {
  const postHost = useReferenceHost();

  setReferenceHost(() => {
    const host = postHost();

    return host && { ...host, hostKey: commentId() };
  });
};
