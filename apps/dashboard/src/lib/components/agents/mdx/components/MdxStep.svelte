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

<li
  class="border-card-foreground/25 relative border-l pb-4 pl-8 last:border-transparent last:pb-0 [counter-increment:agent-step]"
>
  <span
    class="border-card-foreground/15 bg-muted text-foreground ring-background absolute -left-3 top-0 flex size-6 items-center justify-center rounded-full border text-xs font-semibold ring-4 before:content-[counter(agent-step)]"
  ></span>
  {#if title}
    <p class="notiptap text-foreground mb-1 mt-0 font-medium leading-6">{title}</p>
  {/if}
  <div class="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
    {@render children()}
  </div>
</li>
