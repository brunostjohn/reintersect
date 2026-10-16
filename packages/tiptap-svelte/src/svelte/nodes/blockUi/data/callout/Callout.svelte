<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import type { BlockUiNode, CalloutAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { flowEntries, TONE_ROLES } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiIcon from "#svelte/nodes/blockUi/interactive/icon/BlockUiIcon.svelte";
  import BlockUiFlow from "#svelte/nodes/blockUi/primitives/BlockUiFlow.svelte";
  import BlockUiGlyph from "#svelte/nodes/blockUi/primitives/BlockUiGlyph.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    attrs: Pick<CalloutAttrs, "tone" | "icon" | "title">;
    nodes: ReadonlyArray<BlockUiNode>;
    configs: ReadonlyArray<ComponentRenderConfig>;
  }

  const { attrs, nodes, configs }: Props = $props();

  const role = $derived(attrs.tone ?? "neutral");
  const presentation = $derived(TONE_ROLES[role]);
  const classes = $derived(TONE_CLASSES[role]);
  const entries = $derived(flowEntries({ children: nodes }));
</script>

<div
  class={cn("notiptap flex min-w-0 gap-2.5 rounded-lg px-3.5 py-3", classes.soft)}
  role="note"
  data-type="uiCallout"
  data-tone={role}
>
  {#if presentation.glyph !== undefined}
    <span class={cn("flex h-5 shrink-0 items-center", classes.ink)}>
      <BlockUiGlyph name={presentation.glyph} class="size-4" />
    </span>
  {:else if attrs.icon !== undefined}
    <span class="flex h-5 shrink-0 items-center text-tone-neutral">
      <BlockUiIcon name={attrs.icon} class="size-4" />
    </span>
  {/if}
  <div class={cn(BLOCK_UI_TYPE.body, "flex min-w-0 flex-1 flex-col gap-1 text-foreground")}>
    {#if presentation.word !== undefined}
      <span class="sr-only">{presentation.word()}</span>
    {/if}
    {#if attrs.title !== undefined}
      <BlockUiLabel
        labelRole="title"
        text={attrs.title}
        as="p"
        class={cn(BLOCK_UI_TYPE.label, "m-0")}
      />
    {/if}
    <BlockUiFlow {entries} children={configs} />
  </div>
</div>
