<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui";
  import { setTabsContext } from "$lib/components/agents/mdx/tabsContext.svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { children }: Props = $props();

  const uid = $props.id();
  const tabs = setTabsContext(uid);

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;

    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const count = tabs.labels.length;

    if (count === 0) return;

    const next = (tabs.active + delta + count) % count;

    tabs.select(next);
    document.getElementById(tabs.triggerId(next))?.focus();
  };
</script>

<div class="my-3">
  <div role="tablist" class="border-card-foreground/15 flex flex-wrap gap-1 border-b">
    {#each tabs.labels as label, index (index)}
      <button
        type="button"
        role="tab"
        id={tabs.triggerId(index)}
        aria-selected={tabs.active === index}
        aria-controls={tabs.panelId(index)}
        tabindex={tabs.active === index ? 0 : -1}
        class={cn(
          "-mb-px min-h-9 rounded-t-md border-b-2 px-3 py-1.5 text-sm font-medium transition-colors",
          tabs.active === index
            ? "border-primary text-foreground"
            : "text-muted-foreground hover:text-foreground border-transparent",
        )}
        onclick={() => tabs.select(index)}
        onkeydown={onKeydown}
      >
        {label}
      </button>
    {/each}
  </div>
  {@render children()}
</div>
