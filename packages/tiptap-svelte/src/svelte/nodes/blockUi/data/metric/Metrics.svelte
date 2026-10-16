<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import { Render } from "@humanspeak/svelte-render";
  import { cn } from "@reintersect/ui/utils";
  import { metricGridClass } from "./metricGrid.ts";

  interface Props {
    items: ReadonlyArray<ComponentRenderConfig>;
  }

  const { items }: Props = $props();
</script>

<div class="notiptap @container/metrics min-w-0" data-type="uiMetrics">
  <div
    class={cn("grid min-w-0 gap-2", metricGridClass(items.length))}
    data-metric-count={items.length}
  >
    {#each items as item, index (index)}
      <Render of={item} />
    {/each}
  </div>
</div>
