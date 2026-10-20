<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    name: string;
    label: string;
    count?: number;
    capped?: boolean;
    children: Snippet;
    actions?: Snippet;
  }

  const { name, label, count, capped = false, children, actions }: Props = $props();

  const headingId = $props.id();
</script>

<section aria-labelledby={headingId} class="flex flex-col gap-1" data-circle-about-section={name}>
  <div class="flex min-h-7 items-center gap-2" data-circle-about-header="">
    <h3 id={headingId} class="text-xs font-semibold uppercase text-muted-foreground">{label}</h3>
    {#if count !== undefined && count > 0}
      <span class="text-xs tabular-nums text-muted-foreground">
        {capped ? m.common_counts_capped({ count }) : count}
      </span>
    {/if}
    {#if actions}
      <div class="ml-auto flex shrink-0 items-center">{@render actions()}</div>
    {/if}
  </div>

  {@render children()}
</section>
