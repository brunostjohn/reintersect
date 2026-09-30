<script lang="ts">
  import type { Snippet } from "svelte";
  import { CONTEXT_HEADING } from "./contextStyles";

  interface Props {
    title: string;
    count: number;
    children: Snippet;
  }

  const { title, count, children }: Props = $props();

  const headingId = $props.id();
</script>

{#if count > 0}
  <section class="flex flex-col gap-2.5" aria-labelledby={headingId}>
    <h3 id={headingId} class={CONTEXT_HEADING}>{title}</h3>
    {@render children()}
  </section>
{/if}
