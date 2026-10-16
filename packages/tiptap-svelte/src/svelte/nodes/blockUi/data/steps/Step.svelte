<script lang="ts">
  import type { StepAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { STATUS_PRESENTATIONS } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiSpinner from "#svelte/nodes/blockUi/frame/spinner/BlockUiSpinner.svelte";
  import BlockUiGlyph from "#svelte/nodes/blockUi/primitives/BlockUiGlyph.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import BlockUiListRow from "#svelte/nodes/blockUi/primitives/BlockUiListRow.svelte";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    attrs: Pick<StepAttrs, "label" | "description" | "state">;
  }

  const { attrs }: Props = $props();

  const uid = $props.id();

  const presentation = $derived(STATUS_PRESENTATIONS[attrs.state]);
  const ink = $derived(TONE_CLASSES[presentation.tone].ink);
  const settled = $derived(
    attrs.state === "success" || attrs.state === "done" || attrs.state === "skipped",
  );
  const emphasised = $derived(attrs.state === "running" || attrs.state === "failure");
</script>

{#snippet glyph()}
  {#if attrs.state === "running"}
    <BlockUiSpinner class={cn("size-4", ink)} />
  {:else}
    <BlockUiGlyph name={presentation.glyph} class={cn("size-4", ink)} />
  {/if}
{/snippet}

{#snippet label()}
  <BlockUiLabel
    labelRole="title"
    text={attrs.label}
    class={cn(
      BLOCK_UI_TYPE.body,
      emphasised ? "font-medium text-foreground" : "text-foreground/90",
      settled && "text-tone-neutral",
    )}
  />
  <span class="sr-only">, {presentation.text()}</span>
{/snippet}

{#snippet description()}
  {#if attrs.description !== undefined}
    <BlockUiLabel labelRole="description" text={attrs.description} class={BLOCK_UI_TYPE.meta} />
  {/if}
{/snippet}

<BlockUiListRow
  leading={glyph}
  title={label}
  description={attrs.description === undefined ? undefined : description}
  titleId="{uid}-label"
  dataType="uiStep"
/>
