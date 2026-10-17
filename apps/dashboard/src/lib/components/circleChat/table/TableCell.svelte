<script lang="ts">
  import type { Snippet } from "svelte";
  import type { TableColumnId } from "./tableSort";
  import { cn } from "@reintersect/ui/utils";
  import { TABLE_CELL, tableColumnClass } from "./tableLayout";

  interface Props {
    column: TableColumnId;
    class?: string;
    children?: Snippet;
  }

  const { column, class: className, children }: Props = $props();
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the table and its rows -->
<div role="cell" class={cn(TABLE_CELL, tableColumnClass(column), className)}>
  {@render children?.()}
</div>
