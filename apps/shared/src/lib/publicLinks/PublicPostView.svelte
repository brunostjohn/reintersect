<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ViewerConversation from "@reintersect/connect-svelte/components/ViewerConversation";
  import { parseReplyPermalinkHash } from "@reintersect/effect/schema/replyPermalink";
  import { createInfiniteQuery } from "@tanstack/svelte-query";
  import { page } from "$app/state";
  import { viewerConversationTarget } from "$lib/connectViewer/links";
  import { Mounted } from "$lib/mounted.svelte";
  import { snapshotRepliesQuery } from "./snapshotReplies";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "post" }>;
  }

  const { link }: Props = $props();

  const hasReplies = $derived(
    link.payload.replies !== null && link.payload.conversation.replyCount > 0,
  );

  const mounted = new Mounted();

  const hash = $derived(mounted.current ? page.url.hash : "");
  const replyId = $derived(parseReplyPermalinkHash(hash)?.replyId ?? null);
  const target = $derived(viewerConversationTarget({ replyId, hash }));
  const repliesQuery = createInfiniteQuery(() =>
    snapshotRepliesQuery({
      token: page.params.token ?? "",
      replies: link.payload.replies,
      replyId,
    }),
  );
</script>

<ViewerConversation
  conversation={link.payload.conversation}
  failure={null}
  replies={hasReplies ? repliesQuery : null}
  composer={false}
  {target}
  chatProvider={null}
  archived={false}
  onRetry={() => undefined}
/>
