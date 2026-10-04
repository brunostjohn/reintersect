<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveReferenceBlock from "./InteractiveReferenceBlock.svelte";
  import StaticReferenceBlock from "./StaticReferenceBlock.svelte";

  interface Props extends ExternalReferenceAttrs {
    class?: string;
  }

  const props: Props = $props();

  const interactive = useRichContentInteractive();
  const attrs = $derived({
    provider: props.provider,
    identifier: props.identifier,
    url: props.url,
    title: props.title,
  });
</script>

{#if interactive.current}
  <InteractiveReferenceBlock {attrs} class={props.class} />
{:else}
  <StaticReferenceBlock {attrs} class={props.class} />
{/if}
