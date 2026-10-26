<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import ActivityPrefetch from "$lib/prefetches/ActivityPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { settle } from "./homeMotion";

  interface Props {
    count: number;
    href: string;
  }

  const { count, href }: Props = $props();

  const intent = usePrefetchIntent();
</script>

{#if intent.active}
  <ActivityPrefetch />
{/if}

{#if count > 0}
  <a
    {href}
    class="group flex h-9 w-fit max-w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    data-home-needs-you={count}
    {@attach intent.attach}
  >
    {#key count}
      <span class="font-medium tabular-nums text-foreground" in:settle>
        {m.activity_needs_you_count({ count })}
      </span>
    {/key}
    <span class="sr-only">{m.home_needs_you_open()}</span>
    <ArrowRight
      class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
      aria-hidden="true"
    />
  </a>
{:else}
  <p class="flex h-9 items-center px-2.5 text-[13px] text-muted-foreground" data-home-needs-you="0">
    {m.activity_nothing_needs_you()}
  </p>
{/if}
