<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HomeSetupChecklist } from "./types";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { testIdProps } from "$lib/utils";
  import HomeSetupPart from "./HomeSetupPart.svelte";
  import { itemsForPart, type SetupPart } from "./items";
  import { SETUP_PART_DEFINITIONS } from "./parts";

  interface Props {
    checklist: HomeSetupChecklist;
    lead?: Snippet;
    hideLabel?: string;
    onHide?: () => void;
  }

  const { checklist, lead, hideLabel = m.sidebar_setup_hide(), onHide }: Props = $props();

  let shownCaptured = $state(false);

  watch(
    () => checklist.visible,
    (visible) => {
      if (!visible || shownCaptured) return;

      shownCaptured = true;
      analytics.capture("setup_checklist_shown", {
        checklist_surface: "home",
        open_items: checklist.openItems.length,
      });
    },
  );

  watch(
    () => (checklist.ready ? checklist.openItems.length : null),
    (open, previous) => {
      if (open === 0 && (previous ?? 0) > 0)
        analytics.capture("setup_checklist_completed", { checklist_surface: "home" });
    },
  );

  let expandedPart = $state<SetupPart | null | undefined>(undefined);

  const firstOpenPart = $derived(
    SETUP_PART_DEFINITIONS.find(
      (definition) => itemsForPart(checklist.openItems, definition.id).length > 0,
    )?.id ?? null,
  );
  const effectiveExpanded = $derived(expandedPart === undefined ? firstOpenPart : expandedPart);

  const togglePart = (part: SetupPart) => {
    expandedPart = effectiveExpanded === part ? null : part;
  };
</script>

{#if checklist.visible}
  <section
    class="flex flex-col gap-4 rounded-xl border border-border/70 p-4 sm:gap-5 sm:p-5"
    aria-labelledby="home-setup-title"
    {...testIdProps("homeSetup")}
  >
    <header class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="home-setup-title" class="text-base font-semibold leading-tight tracking-[-0.01em]">
          {m.sidebar_setup_title({ workspaceName: checklist.workspaceName })}
        </h2>
        <span class="text-xs tabular-nums text-muted-foreground">
          {m.sidebar_setup_progress_count({
            doneCount: checklist.doneCount,
            total: checklist.total,
          })}
        </span>
      </div>
      <button
        type="button"
        class="-mr-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={hideLabel}
        onclick={() => {
          checklist.dismiss();
          onHide?.();
        }}
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </header>

    <div class="flex flex-col gap-1 sm:gap-3">
      {@render lead?.()}
      {#each SETUP_PART_DEFINITIONS as definition (definition.id)}
        <HomeSetupPart
          {definition}
          items={itemsForPart(checklist.items, definition.id)}
          expanded={effectiveExpanded === definition.id}
          onToggle={() => togglePart(definition.id)}
          onSelect={(item) => checklist.select(item)}
          onSkip={(id) => checklist.skip(id)}
        />
      {/each}
    </div>
  </section>
{/if}
