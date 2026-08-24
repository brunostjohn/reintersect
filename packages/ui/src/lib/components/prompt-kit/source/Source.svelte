<script lang="ts">
  import { HoverCard } from "#lib/components/ui/hover-card/index.js";
  import {
    SourceClass,
    setSourceContext,
  } from "#lib/components/prompt-kit/source/source-context.svelte.js";
  import type { Snippet } from "svelte";

  let {
    href,
    children,
  }: {
    href: string;
    children: Snippet;
  } = $props();

  // svelte-ignore state_referenced_locally
  const contextInstance = new SourceClass({ href });
  setSourceContext(contextInstance);

  $effect(() => {
    contextInstance.setHref(href);
  });
</script>

<HoverCard openDelay={150} closeDelay={0}> {@render children()} </HoverCard>
