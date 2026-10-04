<script lang="ts">
  import type { ReferenceBlockAuthor } from "./types";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";

  interface Props {
    author: ReferenceBlockAuthor | undefined;
    at: number | undefined;
  }

  const { author, at }: Props = $props();

  const timestamp = useTimestamp(() => ({ time: new Date(at ?? 0), live: false }));
</script>

{#if author || at !== undefined}
  <div
    class="flex min-w-0 items-center gap-1.5 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4 py-2.5 text-[13px] leading-[1.4] text-muted-foreground"
  >
    {#if author}
      <FacehashAvatar
        id={author.name}
        name={author.name}
        imageUrl={author.imageUrl}
        class="size-5 shrink-0 rounded-full text-[9px]"
      />
      <span class="min-w-0 truncate text-foreground/85">{author.name}</span>
    {/if}
    {#if author && at !== undefined}
      <span aria-hidden="true">·</span>
    {/if}
    {#if at !== undefined}
      <span class="shrink-0 tabular-nums">{timestamp.time}</span>
    {/if}
  </div>
{/if}
