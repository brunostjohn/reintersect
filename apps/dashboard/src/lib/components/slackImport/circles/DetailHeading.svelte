<script lang="ts">
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    title: string;
    meta?: string;
    description?: string;
  }

  const { title, meta, description }: Props = $props();

  const { ui } = useWorkbench();
</script>

<header class="flex flex-col gap-1 border-b border-border/70 px-4 py-3.5 sm:px-5">
  <h2
    class="flex min-w-0 items-baseline gap-2 rounded-md text-base font-semibold tracking-[-0.01em] outline-none"
    tabindex="-1"
    {@attach ui.focus.heading}
  >
    <span class="truncate">{title}</span>
    {#if meta}
      <span
        class="shrink-0 text-[13px] font-normal tracking-normal text-muted-foreground tabular-nums"
      >
        {meta}
      </span>
    {/if}
  </h2>

  {#if description}
    <p class="max-w-prose text-pretty text-[13px] leading-5 text-muted-foreground">
      {description}
    </p>
  {/if}
</header>
