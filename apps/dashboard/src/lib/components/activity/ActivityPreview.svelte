<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Timestamp } from "@reintersect/ui";
  import ChatListSkeleton from "$lib/components/chatSurface/ChatListSkeleton.svelte";
  import ActivityCtaSkeleton from "./ActivityCtaSkeleton.svelte";
  import ActivityPaneState from "./ActivityPaneState.svelte";
  import { isOwnPromiseItem } from "./activityEntry";
  import { hasLiveHost } from "./activityHref";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
    ondelete: () => void;
  }

  const { entry, slots, ondelete }: Props = $props();

  const CTA_KINDS: ReadonlySet<ActivityEntry["subjectKind"]> = new Set([
    "circle",
    "call",
    "moveRequest",
    "appPublishRequest",
    "integration",
    "appStream",
  ]);

  const skeleton = $derived.by(() => {
    if (!hasLiveHost(entry)) return null;
    if (isOwnPromiseItem(entry) || CTA_KINDS.has(entry.subjectKind)) return "cta";
    if (entry.subjectKind === "dm") return "dm";

    return entry.subjectKind === "chatMessage" && entry.postId === null ? "circle" : "pane";
  });
</script>

<header
  class="flex min-w-0 shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-2 ps-3 [@container_activity_(min-width:48rem)]:ps-4"
  data-activity-preview-header=""
>
  {@render slots.leading()}
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <h2
      class={cn(
        "truncate text-sm font-semibold leading-5",
        entry.titleByMachine ? "text-muted-foreground" : "text-foreground",
      )}
    >
      {entry.title ?? untitledLabel(entry.subjectKind)}
    </h2>
    {@render slots.reason()}
  </div>
  {@render slots.actions()}
</header>

<article
  class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
  data-activity-preview={entry.id}
>
  {#if entry.unavailable}
    <ActivityPaneState
      icon={Lock}
      title={m.activity_unavailable_title()}
      body={entry.circle
        ? m.activity_unavailable_body_circle({ circle: entry.circle.name })
        : m.activity_unavailable_body()}
      data-activity-unavailable=""
    >
      {#snippet action()}
        {#if !entry.deleted}
          <Button variant="outline" size="sm" class="h-8 px-3 text-[13px]" onclick={ondelete}>
            {m.activity_remove_from_activity()}
          </Button>
        {/if}
      {/snippet}
    </ActivityPaneState>
  {:else if skeleton === "cta"}
    <ActivityCtaSkeleton />
  {:else if skeleton !== null}
    <div class="mt-auto flex min-h-0 flex-col" data-activity-preview-skeleton={skeleton}>
      <ChatListSkeleton variant={skeleton} />
    </div>
  {:else}
    <div
      class="flex w-full max-w-2xl flex-col gap-1 px-3 py-5 text-[13px] text-muted-foreground [@container_activity_(min-width:48rem)]:px-4"
    >
      <p class="tabular-nums">
        <Timestamp size="xs" time={entry.lastEventAt} live={false} />
      </p>
      {#if entry.summary}
        <p class="text-pretty text-foreground/85" data-activity-preview-summary="">
          {entry.summary}
        </p>
      {/if}
      <p>{m.activity_preview_hint()}</p>
    </div>
  {/if}
</article>
