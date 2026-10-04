<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { Option } from "effect";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import { appendTableColumn, appendTableRow, tableEdgeTarget } from "./tableEdge.ts";
  import { TableEdgeHover } from "./tableEdgeHover.svelte.ts";
  import { coverElement } from "./tableFloating.ts";
  import {
    TABLE_EDGE_STRIP_BAR_CLASS,
    TABLE_EDGE_STRIP_BAR_DISABLED_CLASS,
    TABLE_EDGE_STRIP_BAR_ENABLED_CLASS,
    TABLE_EDGE_STRIP_CLASS,
  } from "./visual.ts";

  interface Props {
    editor: Editor;
  }

  interface StripOptions {
    label: string;
    placement: "right" | "bottom";
    disabled: boolean;
    onadd: () => void;
  }

  const { editor }: Props = $props();

  const hover = new TableEdgeHover();
  const editorState = editorDerived({ editor: () => editor, selector: (current) => current.state });

  const target = $derived(
    Option.flatMap(Option.fromNullable(hover.table), (element) =>
      tableEdgeTarget({ view: editor.view, state: editorState.current, element }),
    ),
  );

  $effect(() => hover.track(editor));

  const keepEditorSelection = (event: MouseEvent) => event.preventDefault();
</script>

{#snippet strip(options: StripOptions)}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <button
          {...mergeProps(props, {
            onmousedown: keepEditorSelection,
            onpointerenter: hover.hold,
            onpointerleave: hover.release,
            onclick: () => {
              if (!options.disabled) options.onadd();
            },
          })}
          type="button"
          aria-label={options.label}
          aria-disabled={options.disabled || undefined}
          class={cn(
            TABLE_EDGE_STRIP_CLASS,
            options.placement === "right"
              ? "inset-y-0 left-full ml-0.5 w-5"
              : "inset-x-0 top-full mt-0.5 h-5",
          )}
        >
          <span
            aria-hidden="true"
            class={cn(
              TABLE_EDGE_STRIP_BAR_CLASS,
              options.placement === "right" ? "h-full w-3.5" : "h-3.5 w-full",
              options.disabled ? TABLE_EDGE_STRIP_BAR_DISABLED_CLASS : TABLE_EDGE_STRIP_BAR_ENABLED_CLASS,
            )}
          >
            <Plus />
          </span>
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content side={options.placement} class="max-w-56">
      {options.disabled ? m.editor_tables_limit_reached() : options.label}
    </Tooltip.Content>
  </Tooltip.Root>
{/snippet}

{#if hover.table && Option.isSome(target)}
  <div
    data-table-chrome
    aria-hidden="false"
    {@attach coverElement(hover.table)}
    class="pointer-events-none invisible fixed left-0 top-0 z-40"
  >
    {@render strip({
      label: m.editor_tables_edge_add_column(),
      placement: "right",
      disabled: !target.value.canGrowColumns,
      onadd: () => appendTableColumn(editor, target.value.pos),
    })}
    {@render strip({
      label: m.editor_tables_edge_add_row(),
      placement: "bottom",
      disabled: !target.value.canGrowRows,
      onadd: () => appendTableRow(editor, target.value.pos),
    })}
  </div>
{/if}
