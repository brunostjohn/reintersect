<script module lang="ts">
  export interface VirtualRow {
    readonly key: string;
    readonly size: number;
  }

  const OVERSCAN = 8;
</script>

<script lang="ts" generics="Row extends VirtualRow">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { PageVirtualRows } from "$lib/components/pageRows";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    rows: readonly Row[];
    label: string;
    row: Snippet<[Row]>;
    class?: string;
  }

  const { rows, label, row, class: className }: Props = $props();

  const workbench = useWorkbench();

  let scroller = $state<HTMLDivElement>();

  const page = $derived(workbench.page.detail);
  const element = $derived(workbench.page.waiting ? null : (page ?? scroller));
</script>

<div
  bind:this={scroller}
  class={cn(
    "@container/rows lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain",
    className,
  )}
>
  <PageVirtualRows
    {rows}
    key={(entry) => entry.key}
    estimate={(entry) => entry.size}
    scroller={element}
    {label}
    overscan={OVERSCAN}
    paddingStart={4}
    paddingEnd={8}
    {row}
  />
</div>
