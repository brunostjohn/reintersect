<script lang="ts">
  import type { Node } from "@tiptap/pm/model";
  import type { ActionScope } from "#svelte/nodes/blockUi/frame/primary.ts";
  import { actionZoneEntries } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { controlVisibleIn } from "#svelte/nodes/blockUi/frame/controlVisibility.ts";
  import { useActionScope, useBlockUiPrimary } from "#svelte/nodes/blockUi/frame/primary.ts";
  import { zoneActs } from "#svelte/nodes/blockUi/interactive/actions/zone.ts";
  import BlockUiButton from "#svelte/nodes/blockUi/interactive/button/BlockUiButton.svelte";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import {
    DispatchFeedback,
    setControlGroup,
  } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import { useBlockUiForm } from "#svelte/nodes/blockUi/interactive/form/formContext.ts";
  import BlockUiMenu from "#svelte/nodes/blockUi/interactive/menu/BlockUiMenu.svelte";
  import {
    BLOCK_UI_ZONE_STRETCH_CLASS,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import { useSlotNodeOf } from "#svelte/nodes/blockUi/primitives/flow.ts";

  interface Props {
    node: Node;
    scope?: ActionScope;
  }

  const { node, scope }: Props = $props();

  const session = useIntegrationBlock();
  const form = useBlockUiForm();
  const slotNodeOf = useSlotNodeOf();
  const plan = useBlockUiPrimary();
  const providedScope = useActionScope();
  const id = $props.id();

  const noteId = `${id}-note`;
  const feedback = new DispatchFeedback();

  const mode = $derived(session?.mode ?? STATIC_MODE);
  const primary = $derived(plan.current === (scope ?? providedScope ?? "root"));
  const entries = $derived(
    actionZoneEntries({
      zone: node.toJSON(),
      primary,
      slotNodeOf,
      isControlVisible: controlVisibleIn(mode),
    }),
  );
  const reason = $derived(
    mode.kind === "cannot-act" &&
      form === undefined &&
      zoneActs(Array.map(entries, (entry) => entry.node))
      ? mode.reason
      : undefined,
  );

  setControlGroup({ feedback, noteId });
</script>

{#if entries.length > 0}
  <div class="@container flex min-w-0 flex-col" data-type="uiActions">
    <div
      class="flex min-w-0 flex-col gap-2 @[280px]:flex-row @[280px]:flex-wrap @[280px]:items-center"
    >
      {#each entries as entry (entry.index)}
        <div
          class={cn(
            "flex min-w-0 flex-col",
            entry.presentation.role === "primary" && "order-first @[280px]:order-none",
          )}
          data-audience-slot={entry.slot}
        >
          {#if entry.kind === "menu"}
            <BlockUiMenu
              node={entry.node}
              presentation={entry.presentation}
              class={BLOCK_UI_ZONE_STRETCH_CLASS}
            />
          {:else}
            <BlockUiButton
              attrs={entry.node.attrs}
              presentation={entry.presentation}
              class={BLOCK_UI_ZONE_STRETCH_CLASS}
            />
          {/if}
        </div>
      {/each}
    </div>
    <ControlFootnote {feedback} {noteId} {reason} />
  </div>
{/if}
