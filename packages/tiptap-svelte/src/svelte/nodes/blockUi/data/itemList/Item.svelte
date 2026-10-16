<script lang="ts">
  import type { ItemSlots } from "./types.ts";
  import { Render } from "@humanspeak/svelte-render";
  import BlockUiListRow from "#svelte/nodes/blockUi/primitives/BlockUiListRow.svelte";

  interface Props {
    href?: string;
    title: string;
    slots: ItemSlots;
  }

  const { href, title, slots }: Props = $props();

  const uid = $props.id();
</script>

{#snippet leading()}
  {#if slots.leading}
    <Render of={slots.leading} />
  {/if}
{/snippet}

{#snippet titleSlot()}
  {#if slots.title}
    <Render of={slots.title} />
  {/if}
{/snippet}

{#snippet description()}
  {#if slots.description}
    <Render of={slots.description} />
  {/if}
{/snippet}

{#snippet trailing()}
  {#if slots.trailing}
    <Render of={slots.trailing} />
  {/if}
{/snippet}

<BlockUiListRow
  leading={slots.leading === undefined ? undefined : leading}
  title={titleSlot}
  description={slots.description === undefined ? undefined : description}
  trailing={slots.trailing === undefined ? undefined : trailing}
  {href}
  titleId="{uid}-title"
  linkTitle={title}
  dataType="uiItem"
/>
