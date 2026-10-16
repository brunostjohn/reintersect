<script lang="ts">
  import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { ButtonPresentation } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { MenuAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
  import {
    decodeAttrs,
    menuAsButton,
    menuEntries,
    ROW_BUTTON,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import Button from "@reintersect/ui/components/Button";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { useIntegrationBlock } from "#svelte/nodes/blockUi/context/index.ts";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiButton from "#svelte/nodes/blockUi/interactive/button/BlockUiButton.svelte";
  import ControlFootnote from "#svelte/nodes/blockUi/interactive/feedback/ControlFootnote.svelte";
  import { useCopyFeedback } from "#svelte/nodes/blockUi/interactive/feedback/copyFeedback.ts";
  import {
    DispatchFeedback,
    useControlGroup,
  } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import ControlGlyph from "#svelte/nodes/blockUi/interactive/icon/ControlGlyph.svelte";
  import {
    BLOCK_UI_BUTTON_VARIANT,
    blockUiButtonClass,
    STATIC_MODE,
  } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import BlockUiMenuContent from "./BlockUiMenuContent.svelte";

  interface Props {
    node: BlockUiNode;
    presentation?: ButtonPresentation;
    class?: string;
  }

  const { node, presentation, class: className }: Props = $props();

  const session = useIntegrationBlock();
  const group = useControlGroup();
  const live = useBlockUiLive();
  const id = $props.id();

  const feedback = group?.feedback ?? new DispatchFeedback();
  const noteId = group?.noteId ?? `${id}-note`;
  const dropdown = new MountWhileOpen(live);
  let busy = $state(false);

  const menu = $derived(Option.getOrUndefined(decodeAttrs(MenuAttrsSchema, node.attrs)));
  const single = $derived(Option.getOrUndefined(menuAsButton(node)));
  const items = $derived(Array.map(menuEntries(node), ({ item }) => item));
  const look = $derived(presentation ?? ROW_BUTTON);
  const mode = $derived(session?.mode ?? STATIC_MODE);

  const copied = useCopyFeedback(() => menu?.label ?? "");

  const markBusy = () => {
    busy = true;

    return () => {
      busy = false;
    };
  };
</script>

{#snippet trigger(props: Record<string, unknown>)}
  {#if menu}
    <Button
      {...props}
      variant={BLOCK_UI_BUTTON_VARIANT[look.role]}
      class={cn(blockUiButtonClass({ role: look.role, size: look.size, iconOnly: false }), className)}
      aria-busy={busy ? "true" : undefined}
      data-role={look.role}
    >
      <ControlGlyph {busy} copy={copied.status} icon={menu.icon} />
      <BlockUiLabel labelRole="action" text={menu.label} class="min-w-0" />
      <ChevronDown class="text-tone-neutral" aria-hidden="true" />
    </Button>
  {/if}
{/snippet}

{#if single}
  <BlockUiButton attrs={single} {presentation} class={className} />
{:else if menu && mode.kind !== "static" && items.length > 0}
  <span class="inline-flex min-w-0 max-w-full flex-col items-start" data-type="uiMenu">
    {#if live.current}
      <Dropdown.Root bind:open={dropdown.open} onOpenChangeComplete={dropdown.settled}>
        <Dropdown.Trigger>
          {#snippet child({ props })}
            {@render trigger(props)}
          {/snippet}
        </Dropdown.Trigger>
        <BlockUiMenuContent
          open={dropdown.mounted}
          {items}
          {feedback}
          {copied}
          {busy}
          onRun={markBusy}
        />
      </Dropdown.Root>
    {:else}
      {@render trigger({
        "aria-haspopup": "menu",
        onclick: openWhenLive(live, () => {
          dropdown.open = true;
        }),
      })}
    {/if}
    {#if !group}
      <ControlFootnote {feedback} {noteId} />
    {/if}
  </span>
{/if}
