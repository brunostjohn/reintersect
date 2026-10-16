<script lang="ts">
  import type { Snippet } from "svelte";
  import { headingLevels } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { untrack } from "svelte";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { provideGlyphOnly } from "#svelte/nodes/blockUi/primitives/glyphOnly.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    part: "leading" | "title" | "trailing";
    text?: string;
    children?: Snippet;
  }

  const { part, text, children }: Props = $props();

  const frame = useBlockUiFrame();

  const level = $derived(headingLevels(frame.headingBase).header);

  if (untrack(() => part) === "leading") provideGlyphOnly();
</script>

{#if part === "title"}
  <svelte:element
    this={`h${level}`}
    data-type="uiHeaderTitle"
    class={["m-0 min-w-0 flex-1 text-foreground", BLOCK_UI_TYPE.blockTitle]}
  >
    <BlockUiLabel labelRole="title" {text}>{@render children?.()}</BlockUiLabel>
  </svelte:element>
{:else if part === "leading"}
  <div
    data-type="uiHeaderLeading"
    class="flex h-[22px] w-5 shrink-0 items-center justify-center text-tone-neutral"
  >
    {@render children?.()}
  </div>
{:else}
  <div
    data-type="uiHeaderTrailing"
    class={[
      "min-w-0 max-w-[40%] shrink-0 break-words pt-0.5 text-end tabular-nums",
      BLOCK_UI_TYPE.meta,
    ]}
  >
    {@render children?.()}
  </div>
{/if}
