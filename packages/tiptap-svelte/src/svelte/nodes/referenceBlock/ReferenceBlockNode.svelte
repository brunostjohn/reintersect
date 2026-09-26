<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import ReferenceBlock from "./ReferenceBlock.svelte";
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
  <ReferenceBlock {attrs} class={props.class} />
{:else}
  <StaticReferenceBlock {attrs} class={props.class} />
{/if}
