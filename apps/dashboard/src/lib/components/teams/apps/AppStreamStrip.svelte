<script lang="ts">
  import type { AppStream } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { getInitialAppConversationPageQuery } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import AppStreamChip from "./AppStreamChip.svelte";
  import { isSubscribed } from "./appConversation";
  import { appStreamScope } from "./appStreamScope";

  interface Props {
    streams: ReadonlyArray<AppStream>;
    teamId: string;
    selectedId: string | null;
    showAll: boolean;
    teamSlug: string;
    countFor: (streamId: string) => number;
    onSelect: (streamId: string | null) => void;
    onToggleShowAll: () => void;
  }

  const {
    streams,
    teamId,
    selectedId,
    showAll,
    teamSlug,
    countFor,
    onSelect,
    onToggleShowAll,
  }: Props = $props();

  const allIntent = usePrefetchIntent();
  const toggleIntent = usePrefetchIntent();
  usePrefetch(() => ({
    queries: allIntent.active
      ? getInitialAppConversationPageQuery({ teamId, ...appStreamScope({ streams, showAll }) })
      : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: toggleIntent.active
      ? getInitialAppConversationPageQuery({
          teamId,
          ...appStreamScope({ streams, showAll: !showAll }),
        })
      : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  const anyUnsubscribed = $derived(streams.some((stream) => !isSubscribed(stream)));
</script>

<div
  class="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
>
  <button
    type="button"
    aria-pressed={selectedId === null}
    class={cn(
      "flex h-8 shrink-0 items-center rounded-full border px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      selectedId === null
        ? "border-foreground/20 bg-muted text-foreground"
        : "border-border/70 text-muted-foreground hover:bg-muted/40 hover:text-foreground",
    )}
    onclick={() => onSelect(null)}
    {@attach allIntent.attach}
  >
    {m.common_labels_all()}
  </button>

  {#each streams as stream (stream.id)}
    <AppStreamChip
      {stream}
      selected={selectedId === stream.id}
      count={countFor(stream.id)}
      {teamSlug}
      {teamId}
      {onSelect}
    />
  {/each}

  {#if anyUnsubscribed}
    <Button
      variant="ghost"
      size="sm"
      class="h-8 shrink-0 px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
      onclick={onToggleShowAll}
      {@attach toggleIntent.attach}
    >
      {showAll ? m.circles_apps_strip_subscribed_only() : m.circles_apps_strip_show_all()}
    </Button>
  {/if}
</div>
