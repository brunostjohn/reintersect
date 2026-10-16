<script lang="ts">
  import type { IconName } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { Snippet } from "svelte";
  import BlockUiIcon from "#svelte/nodes/blockUi/interactive/icon/BlockUiIcon.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";

  interface Props {
    icon?: IconName;
    text: string;
    children?: Snippet;
  }

  const { icon, text, children }: Props = $props();
</script>

<li
  class="m-0 inline-flex min-w-0 max-w-full items-start p-0 after:whitespace-pre after:content-[var(--list-separator)] last:after:content-none"
  data-type="uiMetaItem"
>
  {#if icon !== undefined}
    <span class="me-1.5 flex h-[18px] shrink-0 items-center">
      <BlockUiIcon name={icon} class="size-3.5" />
    </span>
  {/if}
  <BlockUiLabel labelRole="meta" {text}>{@render children?.()}</BlockUiLabel>
</li>
