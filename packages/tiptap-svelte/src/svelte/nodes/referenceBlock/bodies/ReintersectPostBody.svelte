<script lang="ts">
  import type { ReintersectPostData } from "#svelte/nodes/externalReference/types.ts";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import { m } from "@reintersect/copy/messages";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import {
    REFERENCE_BODY_META_CLASS,
    REFERENCE_PILL_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    post: ReintersectPostData;
  }

  const { post }: Props = $props();

  const settled = $derived(post.currentDecisionTitle?.trim() || undefined);
  const authorName = $derived(post.author?.name);
  const byline = $derived(conversationHasByline(post.author?.kind));
  const replies = $derived(m.common_counts_replies({ count: post.replyCount }));
</script>

<div class="flex min-w-0 flex-col gap-2">
  <p class={REFERENCE_BODY_META_CLASS}>
    {#if post.circle}
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <span class="select-none text-[12px] leading-none" aria-hidden="true"
          >{post.circle.emoji ?? "#"}</span
        >
        <span class="max-w-[20ch] truncate text-foreground/85">{post.circle.name}</span>
      </span>
    {/if}
    {#if byline}
      <span class="inline-flex min-w-0 items-center gap-1.5">
        <FacehashAvatar
          id={post.author?.id ?? post.id}
          name={authorName ?? ""}
          loading={authorName === undefined}
          imageUrl={post.author?.imageUrl}
          class="size-5 shrink-0 rounded-full text-[9px]"
        />
        {#if authorName}
          <span class="max-w-[20ch] truncate">{authorName}</span>
        {:else}
          <Skeleton tag="span" class="inline-block h-3 w-24" aria-hidden="true" />
        {/if}
      </span>
    {/if}
    <span class="inline-flex shrink-0 items-center gap-1.5 tabular-nums">
      <MessageSquare class="size-3.5 shrink-0" aria-hidden="true" />
      {replies}
    </span>
  </p>
  {#if settled}
    <p class="flex min-w-0 items-center gap-2 text-[13px] leading-[1.4] text-foreground/85">
      <span class={REFERENCE_PILL_CLASS}>{m.common_labels_decided()}</span>
      <span class="min-w-0 truncate">{settled}</span>
    </p>
  {/if}
</div>
