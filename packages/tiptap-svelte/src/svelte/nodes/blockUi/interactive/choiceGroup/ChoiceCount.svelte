<script lang="ts">
  import type { ChoiceResult } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { m } from "@reintersect/copy/messages";
  import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";

  interface Props {
    result: ChoiceResult;
  }

  const { result }: Props = $props();

  const hydration = useContentHydration();

  const count = $derived(
    formatBlockNumber({ value: result.count, density: "full", hydrated: hydration.current }),
  );
</script>

<span class="tabular-nums" title={count.compact ? count.exact : undefined} aria-hidden="true"
  >{count.text}</span
>
<span class="sr-only"
  >{m.integration_blocks_interactive_choice_count({ count: result.count })}</span
>
{#if result.leading}
  <span class="sr-only">{m.integration_blocks_interactive_choice_leading()}</span>
{/if}
