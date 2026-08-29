<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import Bot from "@lucide/svelte/icons/bot";
  import { conversationPath } from "@reintersect/effect/schema";
  import { contentToPlainText } from "@reintersect/tiptap-svelte";
  import { Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { base } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";
  import { useIsTruncated } from "$lib/hooks/useIsTruncated.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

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

  const label = $derived(title || "Untitled conversation");
  const teamSlug = $derived(post?.team?.slug);
  const href = $derived(
    teamSlug === undefined ? undefined : `${base}${conversationPath({ postId, teamSlug })}`,
  );

  const truncation = useIsTruncated();

  const chipClass =
    "border-border/60 bg-background/60 text-muted-foreground inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs backdrop-blur";
</script>

{#snippet body()}
  <Bot class="size-3 shrink-0" />
  <span class="shrink-0">Started from</span>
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
          class="{chipClass} transition-colors hover:text-foreground"
          {...testIdProps("startedFromChip")}
        >
          {@render body()}
        </a>
      {:else}
        <span {...props} class={chipClass} {...testIdProps("startedFromChip")}>
          {@render body()}
        </span>
      {/if}
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content class="max-w-xs whitespace-normal break-words">{label}</Tooltip.Content>
</Tooltip.Root>
