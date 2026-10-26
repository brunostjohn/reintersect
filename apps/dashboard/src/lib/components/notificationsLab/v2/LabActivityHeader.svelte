<script module lang="ts">
  import type { ActivityTab } from "./types";

  export const ACTIVITY_PANEL_ID = "activity-panel";

  export const activityTabId = (tab: ActivityTab) => `activity-tab-${tab}`;

  const ORDER: ReadonlyArray<ActivityTab> = ["needsYou", "worthKnowing"];

  const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1 };
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { NEEDS_YOU_BADGE_CAP } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import ActivityPrefetch from "$lib/prefetches/ActivityPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    tab: ActivityTab;
    pending: number;
    onshow: (tab: ActivityTab) => void;
  }

  const { tab, pending, onshow }: Props = $props();

  const needsYouIntent = usePrefetchIntent();

  const pendingLabel = $derived(
    pending > NEEDS_YOU_BADGE_CAP ? m.activity_badge_cap() : String(pending),
  );
  const tabs = $derived([
    { id: "needsYou" as const, label: m.notifications_lab_section_needs_you(), count: pending },
    { id: "worthKnowing" as const, label: m.notifications_lab_section_worth_knowing(), count: 0 },
  ]);

  const onkeydown = (event: KeyboardEvent & { currentTarget: HTMLButtonElement }) => {
    const step = STEPS[event.key];

    if (step === undefined) return;

    const next = ORDER[(ORDER.indexOf(tab) + step + ORDER.length) % ORDER.length] ?? tab;

    event.preventDefault();
    onshow(next);
    event.currentTarget.parentElement
      ?.querySelector<HTMLElement>(`#${activityTabId(next)}`)
      ?.focus();
  };
</script>

{#if needsYouIntent.active && tab !== "needsYou"}
  <ActivityPrefetch />
{/if}

<header class="flex h-12 items-center" data-activity-list-header="">
  <h1 class="sr-only">{m.activity_title()}</h1>
  <div role="tablist" aria-label={m.activity_title()} class="flex min-w-0 items-baseline gap-4">
    {#each tabs as item (item.id)}
      <button
        type="button"
        role="tab"
        id={activityTabId(item.id)}
        aria-selected={tab === item.id}
        aria-controls={ACTIVITY_PANEL_ID}
        tabindex={tab === item.id ? 0 : -1}
        class={cn(
          "flex shrink-0 items-baseline gap-1.5 rounded-sm text-lg font-semibold leading-7 tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          tab === item.id ? "text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
        data-activity-tab={item.id}
        onclick={() => onshow(item.id)}
        {onkeydown}
        {@attach item.id === "needsYou" ? needsYouIntent.attach : undefined}
      >
        {item.label}
        {#if item.count > 0}
          <span class="text-sm font-medium tabular-nums text-muted-foreground" aria-hidden="true">
            {pendingLabel}
          </span>
          <span class="sr-only">{m.activity_needs_you_count({ count: item.count })}</span>
        {/if}
      </button>
    {/each}
  </div>
</header>
