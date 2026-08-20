<script lang="ts">
  import type { Snippet } from "svelte";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { props: attributes, children }: Props = $props();

  const title = $derived(stringAttr(attributes.title));
</script>

<div class="border-primary/30 bg-primary/5 my-3 rounded-xl border p-4">
  {#if title}
    <p class="notiptap text-foreground m-0 mb-2 text-base font-semibold">{title}</p>
  {/if}
  <div class="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
    {@render children()}
  </div>
</div>
