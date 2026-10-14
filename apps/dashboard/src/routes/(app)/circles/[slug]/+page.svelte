<script lang="ts">
  import type { PageProps } from "./$types";
  import { replyPath } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { CircleChatViewSlot, useCircleChatSurface } from "$lib/components/circleChat/shell";
  import { useZeroQuery } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks/usePermalinkHash.svelte";
  import CircleFeed from "./CircleFeed.svelte";

  const { data }: PageProps = $props();

  const surface = useCircleChatSurface();
  const chatLink = usePermalinkHash(() => "chatMessage");
  const legacyChatLink = $derived(surface.state === "legacy" ? chatLink.id : null);
  const linkedReply = useZeroQuery(() =>
    legacyChatLink === null ? undefined : queries.replies.location({ id: legacyChatLink }),
  );

  const filedReplyPath = $derived.by(() => {
    const reply = linkedReply.current;

    if (legacyChatLink === null || linkedReply.stale || !reply?.postId) return undefined;

    return replyPath({
      teamSlug: data.slug,
      postId: reply.postId,
      replyId: reply.id,
      parentReplyId: reply.repliesToId,
    });
  });
  const findingChatLink = $derived(
    legacyChatLink !== null &&
      (linkedReply.stale || !(linkedReply.complete || linkedReply.error !== undefined)),
  );

  $effect(() => {
    if (filedReplyPath === undefined) return;

    void goto(filedReplyPath, { replaceState: true });
  });
</script>

{#if surface.state === "chat"}
  <CircleChatViewSlot composerAutofocus={page.state.focusComposer} />
{:else if surface.state === "legacy" && filedReplyPath === undefined && !findingChatLink}
  <CircleFeed slug={data.slug} />
{/if}
