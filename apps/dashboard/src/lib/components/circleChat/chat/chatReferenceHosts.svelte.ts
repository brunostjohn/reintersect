import type { JSONContent } from "@tiptap/core";
import { hasNode } from "@reintersect/tiptap/isomorphic";
import { referenceContextsByKey, setReferenceHost } from "@reintersect/tiptap-svelte";
import { queries } from "@reintersect/zero";
import { POST_REFERENCE_HOST_KEY } from "$lib/components/teams/postView/postReferenceHost.svelte";
import { useZeroQuery } from "$lib/components/zero";

export const holdsBlock = (content: JSONContent | null) => hasNode(content, "referenceBlock");

export interface MessageReferenceHostOptions {
  readonly messageId: () => string;
  readonly content: () => JSONContent | null;
  readonly live: () => boolean;
}

export const provideMessageReferenceHost = ({
  messageId,
  content,
  live,
}: MessageReferenceHostOptions) => {
  const rows = useZeroQuery(() =>
    live() && holdsBlock(content())
      ? queries.referenceContexts.forMessage({ messageId: messageId() })
      : undefined,
  );
  const contexts = $derived(referenceContextsByKey(rows.current ?? []));

  setReferenceHost(() => ({ hostKey: messageId(), contexts: () => contexts }));
};

export interface OpeningReferenceHostOptions {
  readonly postId: () => string;
  readonly content: () => JSONContent | null;
}

export const provideOpeningReferenceHost = ({ postId, content }: OpeningReferenceHostOptions) => {
  const rows = useZeroQuery(() =>
    holdsBlock(content()) ? queries.referenceContexts.forPost({ postId: postId() }) : undefined,
  );
  const contexts = $derived(referenceContextsByKey(rows.current ?? []));

  setReferenceHost(() => ({
    postId: postId(),
    hostKey: POST_REFERENCE_HOST_KEY,
    contexts: () => contexts,
  }));
};
