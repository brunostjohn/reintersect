<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Bot from "@lucide/svelte/icons/bot";
  import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath, replyPath } from "@reintersect/effect/schema";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { base } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useIsTruncated } from "$lib/hooks/useIsTruncated.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    postId: string;
    replyId?: string;
  }

  const { postId, replyId }: Props = $props();

  const postQuery = useZeroQuery(() => queries.posts.recent({ postIds: [postId] }));
  const post = $derived(postQuery.current?.[0]);

  const title = $derived.by(() => {
    if (!post?.title) return "";

    try {
      return contentToPlainText(post.title as JSONContent, "title").trim();
    } catch {
      return "";
    }
  });

  const label = $derived(title || m.common_labels_untitled_conversation());
  const prefix = $derived(
    replyId === undefined
      ? m.agents_conversation_started_from()
      : m.agents_conversation_continued_from_thread(),
  );
  const teamSlug = $derived(post?.team?.slug);
  const path = $derived.by(() => {
    if (teamSlug === undefined) return undefined;
    if (replyId === undefined) return conversationPath({ postId, teamSlug });

    return replyPath({ postId, teamSlug, replyId, parentReplyId: null });
  });
  const href = $derived(path === undefined ? undefined : `${base}${path}`);

  const truncation = useIsTruncated();

  const chipClass =
    "border-border/60 bg-background/60 text-muted-foreground inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur";
</script>

{#snippet body()}
  <span class="shrink-0">{prefix}</span>
  <span class="min-w-0 max-w-[220px] truncate" {@attach truncation.watch(label)}>
    {label}
  </span>
{/snippet}

<Tooltip.Root delayDuration={700} disabled={!truncation.truncated}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      {#if href}
        <a
          {...props}
          {href}
          class="{chipClass} transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
          {...testIdProps("startedFromChip")}
        >
          <CornerUpLeft class="size-3 shrink-0" aria-hidden="true" />
          {@render body()}
        </a>
      {:else}
        <span {...props} class={chipClass} {...testIdProps("startedFromChip")}>
          <Bot class="size-3 shrink-0" />
          {@render body()}
        </span>
      {/if}
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-xs whitespace-normal break-words">{label}</Tooltip.Content>
</Tooltip.Root>
