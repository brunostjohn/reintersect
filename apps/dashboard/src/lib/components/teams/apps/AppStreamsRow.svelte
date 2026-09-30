<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { appStreamsPath } from "@reintersect/effect/schema";
  import { cn, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { AppStreamAvatar } from "$lib/components/identity";
  import { useZeroQuery } from "$lib/components/zero";
  import { appStreamAvatar } from "$lib/identity/actorIdentity";
  import { useAppConversationPrefetchIntent } from "$lib/prefetches/useAppConversationPrefetch.svelte";
  import { unseenLabel } from "./unseen";
  import { useAppStreamUnseen } from "./useAppStreamUnseen.svelte";

  interface Props {
    teamId: string | null;
    teamSlug: string;
    myMembershipCreatedAt: number | null;
  }

  const { teamId, teamSlug, myMembershipCreatedAt }: Props = $props();

  const intent = useAppConversationPrefetchIntent(() => (teamId ? { teamId } : undefined));

  const STACK_LIMIT = 3;
  const OVERFLOW_MAX = 99;

  const streamsQuery = useZeroQuery(
    () => (teamId ? queries.appStreams.forCircle({ teamId }) : undefined),
    { ttl: "5m" },
  );
  const streams = $derived(streamsQuery.current ?? []);
  const unseen = useAppStreamUnseen(() => ({ teamId, streams, myMembershipCreatedAt }));
  const overflowing = $derived(streams.length > STACK_LIMIT);
  const stacked = $derived(overflowing ? streams.slice(0, STACK_LIMIT - 1) : streams);
  const overflowCount = $derived(Math.min(streams.length - stacked.length, OVERFLOW_MAX));
  const unseenCount = $derived(unseenLabel(unseen.total));
  const newLabel = $derived(m.circles_apps_row_unseen({ count: unseenCount }));
</script>

{#if streams.length > 0}
  <a
    href={appStreamsPath({ teamSlug })}
    {@attach intent.attach}
    aria-label={unseen.total > 0
      ? m.circles_apps_row_label_with_unseen({ count: unseenCount })
      : m.circles_apps_label()}
    class="@container group mt-2 flex h-12 items-center gap-2.5 rounded-xl border border-muted-foreground/20 px-3 transition-colors hover:border-muted-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:mt-0"
  >
    <span class="flex shrink-0 items-center gap-1.5">
      {#each stacked as stream (stream.id)}
        <AppStreamAvatar avatar={appStreamAvatar(stream)} class="size-7" />
      {/each}
      {#if overflowing}
        <span
          class={cn(
            "flex h-7 min-w-7 items-center justify-center rounded-full bg-muted px-1.5 font-medium leading-none tabular-nums text-muted-foreground",
            overflowCount >= 10 ? "text-[10px]" : "text-[11px]",
          )}
        >
          +{overflowCount}
        </span>
      {/if}
    </span>

    <span class="truncate text-[13px]">{m.circles_apps_label()}</span>

    {#if unseen.total > 0}
      <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">{newLabel}</span>
    {/if}

    <ChevronRight class="ml-auto size-3.5 shrink-0 text-muted-foreground" />
  </a>
{:else if streamsQuery.error}
  <p class="mt-2 flex h-12 items-center text-sm text-muted-foreground md:mt-0">
    {m.circles_apps_load_failed()}
  </p>
{:else if teamId === null || !streamsQuery.complete}
  <div
    role="status"
    aria-busy="true"
    aria-label={m.circles_apps_label()}
    class="mt-2 flex h-12 items-center gap-2.5 rounded-xl border border-muted-foreground/20 px-3 md:mt-0"
  >
    <Skeleton tag="span" class="size-7 rounded-full" />
    <Skeleton tag="span" class="h-3 w-16 rounded" />
  </div>
{/if}
