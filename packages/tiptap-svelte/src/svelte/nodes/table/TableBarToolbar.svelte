<script module lang="ts">
  const KEY_TARGETS: Readonly<Record<string, (length: number, index: number) => number>> = {
    ArrowRight: (length, index) => (index + 1) % length,
    ArrowLeft: (length, index) => (index - 1 + length) % length,
    Home: () => 0,
    End: (length) => length - 1,
  };
</script>

<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { TableBarStatus } from "./tableBarStatus.ts";
  import BetweenHorizontalEnd from "@lucide/svelte/icons/between-horizontal-end";
  import BetweenHorizontalStart from "@lucide/svelte/icons/between-horizontal-start";
  import BetweenVerticalEnd from "@lucide/svelte/icons/between-vertical-end";
  import BetweenVerticalStart from "@lucide/svelte/icons/between-vertical-start";
  import Columns3 from "@lucide/svelte/icons/columns-3";
  import PanelTop from "@lucide/svelte/icons/panel-top";
  import Rows3 from "@lucide/svelte/icons/rows-3";
  import TableCellsMerge from "@lucide/svelte/icons/table-cells-merge";
  import TableCellsSplit from "@lucide/svelte/icons/table-cells-split";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Separator } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import TableBarButton from "./TableBarButton.svelte";
  import TableBarMenu from "./TableBarMenu.svelte";
  import { TABLE_BAR_SEPARATOR_CLASS } from "./visual.ts";

  interface Props {
    editor: Editor;
    status: TableBarStatus;
  }

  const { editor, status }: Props = $props();

  const focusedEditor = () => editor.chain().focus();

  const rowLimit = $derived(status.canGrowRows ? null : m.editor_tables_limit_reached());
  const columnLimit = $derived(status.canGrowColumns ? null : m.editor_tables_limit_reached());

  const rowInserts = $derived([
    {
      label: m.editor_tables_bar_row_insert_above(),
      icon: BetweenHorizontalStart,
      disabledReason: rowLimit,
      run: () => focusedEditor().addRowBefore().run(),
    },
    {
      label: m.editor_tables_bar_row_insert_below(),
      icon: BetweenHorizontalEnd,
      disabledReason: rowLimit,
      run: () => focusedEditor().addRowAfter().run(),
    },
  ]);
  const columnInserts = $derived([
    {
      label: m.editor_tables_bar_column_insert_left(),
      icon: BetweenVerticalStart,
      disabledReason: columnLimit,
      run: () => focusedEditor().addColumnBefore().run(),
    },
    {
      label: m.editor_tables_bar_column_insert_right(),
      icon: BetweenVerticalEnd,
      disabledReason: columnLimit,
      run: () => focusedEditor().addColumnAfter().run(),
    },
  ]);
  const rowRemove = {
    label: m.editor_tables_bar_row_delete(),
    icon: Trash2,
    disabledReason: null,
    destructive: true,
    run: () => focusedEditor().deleteRow().run(),
  };
  const columnRemove = {
    label: m.editor_tables_bar_column_delete(),
    icon: Trash2,
    disabledReason: null,
    destructive: true,
    run: () => focusedEditor().deleteColumn().run(),
  };

  const moveFocus = (event: KeyboardEvent & { currentTarget: HTMLDivElement }) => {
    if (!(event.target instanceof HTMLElement)) return;

    const controls = Array.fromIterable(
      event.currentTarget.querySelectorAll<HTMLElement>(":scope > [data-table-bar-control]"),
    );
    const current = controls.indexOf(event.target);

    if (current === -1) return;

    if (event.key === "Escape") {
      if (event.target.getAttribute("aria-expanded") === "true") return;

      event.preventDefault();
      editor.commands.focus();
      return;
    }

    Option.map(Option.fromNullable(KEY_TARGETS[event.key]), (target) => {
      event.preventDefault();
      controls[target(controls.length, current)]?.focus();
    });
  };
</script>

<div
  role="toolbar"
  aria-label={m.editor_tables_bar_label()}
  aria-orientation="horizontal"
  tabindex="-1"
  onkeydown={moveFocus}
  class={cn(COMPACT_MENU_CONTENT_CLASS, "flex min-w-0 items-center gap-0.5")}
>
  <TableBarMenu
    label={m.editor_tables_bar_row()}
    icon={Rows3}
    inserts={rowInserts}
    remove={rowRemove}
  />
  <TableBarMenu
    label={m.editor_tables_bar_column()}
    icon={Columns3}
    inserts={columnInserts}
    remove={columnRemove}
  />
  <Separator orientation="vertical" class={TABLE_BAR_SEPARATOR_CLASS} />
  <TableBarButton
    label={m.editor_tables_bar_header_row()}
    icon={PanelTop}
    pressed={status.headerRow}
    onclick={() => focusedEditor().toggleHeaderRow().run()}
  />
  <TableBarButton
    label={m.editor_tables_bar_merge()}
    icon={TableCellsMerge}
    disabled={!status.canMerge}
    onclick={() => focusedEditor().mergeCells().run()}
  />
  <TableBarButton
    label={m.editor_tables_bar_split()}
    icon={TableCellsSplit}
    disabled={!status.canSplit}
    onclick={() => focusedEditor().splitCell().run()}
  />
  <Separator orientation="vertical" class={TABLE_BAR_SEPARATOR_CLASS} />
  <TableBarButton
    label={m.editor_tables_bar_delete()}
    icon={Trash2}
    destructive
    onclick={() => focusedEditor().deleteTable().run()}
  />
</div>
