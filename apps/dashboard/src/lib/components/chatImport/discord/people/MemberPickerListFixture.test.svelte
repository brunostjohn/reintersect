<script lang="ts" generics="TRow, TStartRow">
  import type { Snippet } from "svelte";
  import type { GetPageQuery, RowKey, ZeroVirtualListController } from "$lib/components/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";

  interface Props {
    getPageQuery: GetPageQuery<TRow, TStartRow>;
    getRowKey: (row: TRow) => RowKey;
    pageSize: number;
    children: Snippet<[TRow, number, TRow | undefined, TRow | undefined]>;
    listSkeleton?: Snippet;
    empty?: Snippet;
    error?: Snippet;
    controller?: ZeroVirtualListController<TRow, TStartRow>;
  }

  let {
    getPageQuery,
    getRowKey,
    pageSize,
    children,
    listSkeleton,
    empty,
    error,
    controller = $bindable(),
  }: Props = $props();

  const firstPage = useZeroQuery(
    () => getPageQuery({ limit: pageSize, start: null, dir: "forward" }).query,
  );
  const rows = $derived<readonly TRow[]>(Array.isArray(firstPage.current) ? firstPage.current : []);

  $effect.pre(() => {
    controller = {
      get loadedRows() {
        return rows;
      },
      get complete() {
        return firstPage.complete;
      },
      get error() {
        return firstPage.error;
      },
    } as unknown as ZeroVirtualListController<TRow, TStartRow>;
  });
</script>

{#if firstPage.error !== undefined}
  {@render error?.()}
{:else if firstPage.loading}
  {@render listSkeleton?.()}
{:else if rows.length === 0}
  {@render empty?.()}
{:else}
  {#each rows as row, index (getRowKey(row))}
    {@render children(row, index, rows[index - 1], rows[index + 1])}
  {/each}
{/if}
