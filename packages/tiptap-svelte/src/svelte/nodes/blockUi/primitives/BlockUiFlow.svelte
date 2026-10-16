<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { FlowEntry } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Render } from "@humanspeak/svelte-render";
  import { BLOCK_UI_SPACE_CLASS } from "./visual.ts";

  interface Props {
    entries: ReadonlyArray<FlowEntry>;
    children: ReadonlyArray<ComponentRenderConfig>;
  }

  const { entries, children }: Props = $props();
</script>

{#each entries as entry (entry.index)}
  {@const child = children[entry.index]}
  {#if child}
    <div
      class={["min-w-0 empty:hidden", BLOCK_UI_SPACE_CLASS[entry.space]]}
      data-space={entry.space}
      data-flow-type={entry.type}
    >
      <Render of={child} />
    </div>
  {/if}
{/each}
