<script lang="ts">
  import { cn } from "#lib/utils.js";
  import ReintersectMark from "./ReintersectMark.svelte";

  interface Props {
    class?: string;
    label?: string;
  }

  const { class: className, label }: Props = $props();

  const rootClass = $derived(
    cn(
      "bg-muted text-foreground inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
      className,
    ),
  );
</script>

{#snippet mark()}
  <ReintersectMark class="h-[62%] w-auto shrink-0" />
{/snippet}

{#if label}
  <span role="img" aria-label={label} class={rootClass}>{@render mark()}</span>
{:else}
  <span aria-hidden="true" class={rootClass}>{@render mark()}</span>
{/if}
