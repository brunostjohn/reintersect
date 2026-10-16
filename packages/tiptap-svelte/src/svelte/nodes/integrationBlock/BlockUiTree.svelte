<script lang="ts">
  import type { Snippet } from "svelte";
  import { Render } from "@humanspeak/svelte-render";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { reportRenderError } from "./frame.ts";
  import { renderBlockUiTree } from "./renderCache.ts";
  import { provideStandaloneBlockUi } from "./standalone.ts";

  interface Props {
    tree: unknown;
    standalone?: boolean;
    fallback?: Snippet;
  }

  const { tree, standalone = false, fallback }: Props = $props();

  const rendered = $derived(Option.getOrUndefined(renderBlockUiTree(tree)));

  if (untrack(() => standalone)) provideStandaloneBlockUi();
</script>

{#if rendered}
  <svelte:boundary onerror={reportRenderError}>
    <Render of={rendered} />

    {#snippet failed()}
      {@render fallback?.()}
    {/snippet}
  </svelte:boundary>
{:else}
  {@render fallback?.()}
{/if}
