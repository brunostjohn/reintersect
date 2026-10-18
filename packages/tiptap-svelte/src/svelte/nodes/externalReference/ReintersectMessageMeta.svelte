<script lang="ts">
  import type { ReintersectMessageData } from "./types";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";

  interface Props {
    message: ReintersectMessageData;
  }

  const { message }: Props = $props();

  const timestamp = useTimestamp(() => ({ time: new Date(message.createdAt), live: false }));
  const SEGMENT_CLASS =
    "-mx-1 -my-1 rounded px-1 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none";
</script>

<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
  {#if message.circle}
    <a href={message.circle.href} class="inline-flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}">
      <span aria-hidden="true">{message.circle.emoji ?? "#"}</span>
      <span class="truncate">{message.circle.name}</span>
    </a>
  {/if}
  {#if message.author}
    <a href={message.author.href} class="inline-flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}">
      <AuthorFace
        id={message.author.id}
        name={message.author.name}
        imageUrl={message.author.imageUrl}
        srcset={message.author.imageSrcset}
        kind={message.author.kind}
        sizes="16px"
        class="size-4 shrink-0"
      />
      {#if message.author.name}
        <span class="truncate">{message.author.name}</span>
      {:else}
        <Skeleton class="h-3 w-24" aria-hidden="true" />
      {/if}
    </a>
  {/if}
  <a href={message.href} class="shrink-0 tabular-nums {SEGMENT_CLASS}">{timestamp.time}</a>
</div>
