<script lang="ts">
  import type { ApiKeyAccess } from "@reintersect/effect/schema";
  import type { ApiKeyStatus, ApiKeysTableProps, ApiKeyTableRow } from "./types";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import ArrowUpDown from "@lucide/svelte/icons/arrow-up-down";
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import {
    AlertDialog,
    Button,
    buttonVariants,
    createSvelteTable,
    Dropdown,
    Skeleton,
    Table,
  } from "@reintersect/ui";
  import {
    type Column,
    type ColumnDef,
    type ColumnFiltersState,
    type FilterFn,
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    type PaginationState,
    type SortingState,
  } from "@tanstack/table-core";
  import { deriveApiKeyTableRows, getNextApiKeyExpiryAt } from "./apiKeyTable";

  const API_KEYS_PER_PAGE = 10;
  const MAX_TIMEOUT_MS = 2_147_483_647;
  const ACCESS_FILTERS = ["read", "readWrite"] as const satisfies readonly ApiKeyAccess[];
  const STATUS_FILTERS = [
    "Active",
    "Expired",
    "Revoked",
  ] as const satisfies readonly ApiKeyStatus[];

  const {
    apiKeys,
    error,
    loading = false,
    refreshing = false,
    onRetry = () => {},
    onRevoke = () => {},
  }: ApiKeysTableProps = $props();

  let revokeDialogOpen = $state(false);
  let revokeKey = $state<ApiKeyTableRow | null>(null);
  let revoking = $state(false);
  let revokeFailed = $state(false);

  const requestRevoke = (row: ApiKeyTableRow) => {
    revokeKey = row;
    revokeFailed = false;
    revoking = false;
    revokeDialogOpen = true;
  };

  const confirmRevoke = async () => {
    if (!revokeKey || revoking) return;

    revoking = true;
    revokeFailed = false;

    try {
      await onRevoke(revokeKey.id);
      revokeDialogOpen = false;
    } catch {
      revoking = false;
      revokeFailed = true;
    }
  };

  let now = $state(Date.now());
  const nextExpiryAt = $derived(getNextApiKeyExpiryAt(apiKeys, now));
  const rows = $derived(deriveApiKeyTableRows(apiKeys, now));

  $effect(() => {
    if (nextExpiryAt === null) return;

    const delay = Math.min(Math.max(nextExpiryAt - now + 1, 0), MAX_TIMEOUT_MS);
    const timeout = window.setTimeout(() => {
      now = Date.now();
    }, delay);

    return () => window.clearTimeout(timeout);
  });

  let sorting = $state<SortingState>([]);
  let columnFilters = $state<ColumnFiltersState>([]);
  let pagination = $state<PaginationState>({
    pageIndex: 0,
    pageSize: API_KEYS_PER_PAGE,
  });

  const matchesSelectedValues: FilterFn<ApiKeyTableRow> = (row, columnId, filterValue) => {
    if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
    return filterValue.some((value) => value === row.getValue(columnId));
  };

  const columns: ColumnDef<ApiKeyTableRow>[] = [
    {
      accessorKey: "name",
      header: m.settings_user_api_keys_column_name(),
      enableSorting: false,
    },
    {
      accessorKey: "maskedKey",
      header: m.settings_user_api_keys_column_key(),
      enableSorting: false,
    },
    {
      accessorKey: "lastUsedAt",
      header: m.settings_user_api_keys_column_last_used(),
      sortingFn: (rowA, rowB, columnId) =>
        (rowA.getValue<number | null>(columnId) ?? -1) -
        (rowB.getValue<number | null>(columnId) ?? -1),
    },
    {
      accessorKey: "access",
      header: m.common_labels_access(),
      filterFn: matchesSelectedValues,
    },
    {
      accessorKey: "status",
      header: m.settings_user_api_keys_column_status(),
      filterFn: matchesSelectedValues,
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
    },
  ];

  const table = createSvelteTable({
    get data() {
      return rows;
    },
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onColumnFiltersChange: (updater) => {
      columnFilters = typeof updater === "function" ? updater(columnFilters) : updater;
    },
    onPaginationChange: (updater) => {
      pagination = typeof updater === "function" ? updater(pagination) : updater;
    },
    onSortingChange: (updater) => {
      sorting = typeof updater === "function" ? updater(sorting) : updater;
    },
    state: {
      get columnFilters() {
        return columnFilters;
      },
      get pagination() {
        return pagination;
      },
      get sorting() {
        return sorting;
      },
    },
  });

  const selectedAccess = $derived(
    (table.getColumn("access")?.getFilterValue() as ApiKeyAccess[] | undefined) ?? [],
  );
  const selectedStatuses = $derived(
    (table.getColumn("status")?.getFilterValue() as ApiKeyStatus[] | undefined) ?? [],
  );
  const activeFilterCount = $derived(selectedAccess.length + selectedStatuses.length);

  const updateFilter = (
    columnId: "access" | "status",
    value: ApiKeyAccess | ApiKeyStatus,
    checked: boolean,
  ) => {
    const column = table.getColumn(columnId);
    const currentValues = (column?.getFilterValue() as string[] | undefined) ?? [];
    const nextValues = checked
      ? [...new Set([...currentValues, value])]
      : currentValues.filter((currentValue) => currentValue !== value);

    column?.setFilterValue(nextValues.length > 0 ? nextValues : undefined);
    pagination = { ...pagination, pageIndex: 0 };
  };

  const clearFilters = () => {
    table.resetColumnFilters();
    pagination = { ...pagination, pageIndex: 0 };
  };

  const toggleSorting = (column: Column<ApiKeyTableRow, unknown>) => {
    const direction = column.getIsSorted();

    if (direction === "asc") {
      column.toggleSorting(true);
      return;
    }

    if (direction === "desc") {
      column.clearSorting();
      return;
    }

    column.toggleSorting(false);
  };

  const getColumnClass = (columnId: string) => {
    switch (columnId) {
      case "name":
        return "min-w-44";
      case "maskedKey":
        return "min-w-56";
      case "lastUsedAt":
        return "min-w-40";
      case "access":
      case "status":
        return "min-w-32";
      case "actions":
        return "w-14 text-right";
      default:
        return "";
    }
  };

  const getStatusDotClass = (status: ApiKeyStatus) => {
    switch (status) {
      case "Active":
        return "bg-emerald-500";
      case "Expired":
        return "bg-amber-500";
      case "Revoked":
        return "bg-destructive";
    }
  };
</script>

{#if error}
  <div
    class="flex min-h-56 flex-col items-center justify-center rounded-lg border px-6 text-center"
  >
    <span class="mb-4 rounded-full bg-destructive/10 p-3 text-destructive">
      <TriangleAlert class="size-5" />
    </span>
    <h4 class="font-medium">{m.settings_user_api_keys_load_error_title()}</h4>
    <p class="mt-1 max-w-sm text-sm text-muted-foreground">
      {m.settings_user_api_keys_load_error_description()}
    </p>
    <Button class="mt-5" variant="outline" onclick={onRetry}>{m.common_actions_try_again()}</Button>
  </div>
{:else if loading}
  <div class="overflow-hidden rounded-lg border" aria-label={m.settings_user_api_keys_loading()}>
    <div
      class="grid min-w-[780px] grid-cols-[1fr_1.25fr_0.9fr_0.75fr_0.75fr_3.5rem] bg-muted/40 px-4"
    >
      {#each [m.settings_user_api_keys_column_name(), m.settings_user_api_keys_column_key(), m.settings_user_api_keys_column_last_used(), m.common_labels_access(), m.settings_user_api_keys_column_status(), ""] as heading, index (`${heading}:${index}`)}
        <div class="flex h-12 items-center text-sm font-medium text-muted-foreground">
          {heading}
        </div>
      {/each}
    </div>
    {#each Array(4) as _, index (index)}
      <div
        class="grid min-w-[780px] grid-cols-[1fr_1.25fr_0.9fr_0.75fr_0.75fr_3.5rem] items-center gap-8 border-t px-4 py-5"
      >
        <Skeleton class="h-4 w-28" />
        <Skeleton class="h-4 w-40" />
        <Skeleton class="h-4 w-24" />
        <Skeleton class="h-4 w-20" />
        <Skeleton class="h-7 w-20 rounded-full" />
      </div>
    {/each}
  </div>
{:else}
  <div class="space-y-3">
    <div class="flex min-h-9 items-center justify-end gap-3">
      {#if refreshing}
        <span class="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LoaderCircle class="size-3.5 animate-spin" />
          {m.common_status_refreshing()}
        </span>
      {/if}

      <Dropdown.Root>
        <Dropdown.Trigger>
          {#snippet child({ props: _props })}
            {@render filterTrigger(_props)}
          {/snippet}
        </Dropdown.Trigger>
        <Dropdown.Content align="end" class="w-52">
          <Dropdown.Label>{m.common_labels_access()}</Dropdown.Label>
          {#each ACCESS_FILTERS as access (access)}
            <Dropdown.CheckboxItem
              checked={selectedAccess.includes(access)}
              onCheckedChange={(checked) => updateFilter("access", access, checked)}
            >
              {access === "readWrite"
                ? m.common_labels_read_and_write()
                : m.common_labels_read_only()}
            </Dropdown.CheckboxItem>
          {/each}
          <Dropdown.Separator />
          <Dropdown.Label>{m.settings_user_api_keys_column_status()}</Dropdown.Label>
          {#each STATUS_FILTERS as status (status)}
            <Dropdown.CheckboxItem
              checked={selectedStatuses.includes(status)}
              onCheckedChange={(checked) => updateFilter("status", status, checked)}
            >
              {m.settings_user_api_keys_status({ status })}
            </Dropdown.CheckboxItem>
          {/each}
          {#if activeFilterCount > 0}
            <Dropdown.Separator />
            <Dropdown.Item onclick={clearFilters}
              >{m.settings_user_api_keys_clear_filters()}</Dropdown.Item
            >
          {/if}
        </Dropdown.Content>
      </Dropdown.Root>
    </div>

    <div class="overflow-hidden rounded-lg border">
      <Table.Root class="min-w-[780px]">
        <Table.Header class="bg-muted/40">
          {#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
            <Table.Row class="hover:bg-transparent">
              {#each headerGroup.headers as header (header.id)}
                <Table.Head class={getColumnClass(header.column.id)}>
                  {#if !header.isPlaceholder}
                    {#if header.column.getCanSort()}
                      <button
                        type="button"
                        class="-ml-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onclick={() => toggleSorting(header.column)}
                      >
                        {header.column.columnDef.header}
                        {#if header.column.getIsSorted() === "asc"}
                          <ArrowUp class="size-3.5" />
                        {:else if header.column.getIsSorted() === "desc"}
                          <ArrowDown class="size-3.5" />
                        {:else}
                          <ArrowUpDown class="size-3.5 opacity-60" />
                        {/if}
                      </button>
                    {:else}
                      {header.column.columnDef.header}
                    {/if}
                  {/if}
                </Table.Head>
              {/each}
            </Table.Row>
          {/each}
        </Table.Header>
        <Table.Body>
          {#each table.getRowModel().rows as row (row.original.id)}
            <Table.Row class="h-16 last:border-0">
              {#each row.getVisibleCells() as cell (cell.id)}
                <Table.Cell class={getColumnClass(cell.column.id)}>
                  {#if cell.column.id === "name"}
                    <span class="font-medium">{row.original.name}</span>
                  {:else if cell.column.id === "maskedKey"}
                    <code class="whitespace-nowrap text-sm text-muted-foreground">
                      {row.original.maskedKey}
                    </code>
                  {:else if cell.column.id === "lastUsedAt"}
                    <span class:italic={row.original.lastUsedAt === null}
                      >{row.original.lastUsed}</span
                    >
                  {:else if cell.column.id === "access"}
                    <span
                      >{row.original.access === "readWrite"
                        ? m.common_labels_read_and_write()
                        : m.common_labels_read_only()}</span
                    >
                  {:else if cell.column.id === "status"}
                    <span
                      class="inline-flex items-center gap-2 rounded-full border bg-background/40 px-3 py-1 text-xs font-medium"
                    >
                      <span
                        class={["size-2 rounded-full", getStatusDotClass(row.original.status)]}
                      ></span>
                      {m.settings_user_api_keys_status({ status: row.original.status })}
                    </span>
                  {:else if cell.column.id === "actions" && row.original.status === "Active"}
                    <Button
                      variant="ghost"
                      size="icon"
                      class="size-8 text-muted-foreground hover:text-destructive"
                      aria-label={m.settings_user_api_keys_revoke_named({ name: row.original.name })}
                      onclick={() => requestRevoke(row.original)}
                    >
                      <Trash2 class="size-4" />
                    </Button>
                  {/if}
                </Table.Cell>
              {/each}
            </Table.Row>
          {:else}
            <Table.Row class="hover:bg-transparent">
              <Table.Cell colspan={columns.length} class="h-56 text-center">
                <div class="mx-auto flex max-w-sm flex-col items-center px-4">
                  <span class="mb-4 rounded-full bg-muted p-3 text-muted-foreground">
                    <KeyRound class="size-5" />
                  </span>
                  {#if apiKeys.length === 0}
                    <h4 class="font-medium">{m.settings_user_api_keys_empty_title()}</h4>
                    <p class="mt-1 text-sm text-muted-foreground">
                      {m.settings_user_api_keys_empty_description()}
                    </p>
                  {:else}
                    <h4 class="font-medium">{m.settings_user_api_keys_no_matches_title()}</h4>
                    <p class="mt-1 text-sm text-muted-foreground">
                      {m.settings_user_api_keys_no_matches_description()}
                    </p>
                    <Button class="mt-4" variant="outline" size="sm" onclick={clearFilters}>
                      {m.settings_user_api_keys_clear_filters()}
                    </Button>
                  {/if}
                </div>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>

    {#if table.getPageCount() > 1}
      <div class="flex items-center justify-between gap-4 pt-1">
        <p class="text-xs text-muted-foreground tabular-nums">
          {m.settings_user_api_keys_page({
            page: table.getState().pagination.pageIndex + 1,
            pageCount: table.getPageCount(),
          })}
        </p>
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            class="size-8"
            aria-label={m.settings_user_api_keys_previous_page()}
            onclick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft class="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            class="size-8"
            aria-label={m.settings_user_api_keys_next_page()}
            onclick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            <ChevronRight class="size-4" />
          </Button>
        </div>
      </div>
    {/if}
  </div>
{/if}

<AlertDialog.Root bind:open={revokeDialogOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.settings_user_api_keys_revoke_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_user_api_keys_revoke_description({
          name: revokeKey?.name ?? m.settings_user_api_keys_revoke_this_key(),
        })}
      </AlertDialog.Description>
    </AlertDialog.Header>
    {#if revokeFailed}
      <p class="text-sm text-destructive" role="alert">
        {m.settings_user_api_keys_revoke_error()}
      </p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={revoking}
        >{m.settings_user_api_keys_keep_key()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={revoking}
        onclick={confirmRevoke}
      >
        {#if revoking}
          <LoaderCircle class="size-4 animate-spin" />
          {m.settings_user_api_keys_revoking()}
        {:else}
          {m.settings_user_api_keys_revoke_key()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

{#snippet filterTrigger(_props: Record<string, unknown>)}
  <Button
    {..._props}
    variant="outline"
    size="sm"
    aria-label={m.settings_user_api_keys_filter_label()}
  >
    <ListFilter class="size-4" />
    {m.settings_user_api_keys_filter()}
    {#if activeFilterCount > 0}
      <span class="rounded-sm bg-muted px-1.5 text-xs tabular-nums"> {activeFilterCount} </span>
    {/if}
  </Button>
{/snippet}
