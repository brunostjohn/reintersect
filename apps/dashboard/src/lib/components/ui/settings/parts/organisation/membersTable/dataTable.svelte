<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { queries } from "@reintersect/backend/zero";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import {
    getCoreRowModel,
    getPaginationRowModel,
    type PaginationState,
  } from "@tanstack/table-core";
  import { Debounced } from "runed";
  import { membersTableColumns } from "$lib/components/ui/settings/parts/organisation/membersTable/columns";
  import InvitePopover from "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, 200);

  let pagination = $state<PaginationState>({ pageIndex: 0, pageSize: 5 });

  const membersQuery = useZeroQuery(() =>
    queries.orgs.orgMembers({
      search: debouncedSearchValue.current.trim() || undefined,
    }),
  );

  const members = $derived(membersQuery.current?.filter((member) => member?.user) ?? []);

  const columns = membersTableColumns();
  const table = createSvelteTable({
    get data() {
      return members;
    },
    state: {
      get pagination() {
        return pagination;
      },
    },
    columns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onPaginationChange: (updater) => {
      if (typeof updater === "function") {
        pagination = updater(pagination);
      } else {
        pagination = updater;
      }
    },
  });
</script>

<div>
  <div class="w-full">
    <div class="flex items-center pb-4">
      <Input
        placeholder="Filter emails..."
        class="max-w-sm"
        bind:value={searchValue}
        disabled={!membersQuery.current}
      />
      <InvitePopover disabled={!membersQuery.current} />
    </div>
  </div>
  <div class="rounded-md border">
    {#if membersQuery.current}
      <Table.Root>
        <Table.Header>
          {#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
            <Table.Row>
              {#each headerGroup.headers as header (header.id)}
                <Table.Head>
                  {#if !header.isPlaceholder}
                    <FlexRender
                      content={header.column.columnDef.header}
                      context={header.getContext()}
                    />
                  {/if}
                </Table.Head>
              {/each}
            </Table.Row>
          {/each}
        </Table.Header>
        <Table.Body>
          {#each table.getRowModel().rows as row (row.id)}
            <Table.Row data-state={row.getIsSelected() && "selected"}>
              {#each row.getVisibleCells() as cell (cell.id)}
                <Table.Cell>
                  <FlexRender content={cell.column.columnDef.cell} context={cell.getContext()} />
                </Table.Cell>
              {/each}
            </Table.Row>
          {:else}
            <Table.Row>
              <Table.Cell colspan={columns.length} class="h-24 text-center">No results.</Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {:else}
      <div class="flex flex-col items-center gap-1 p-4 text-muted-foreground">
        <LoaderCircle class="animate-spin" />
        <p>Fetching members...</p>
      </div>
    {/if}
  </div>
  <div class="flex items-center justify-end space-x-2 py-4">
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        table.previousPage();
      }}
      disabled={!table.getCanPreviousPage()}
    >
      Previous
    </Button>
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        table.nextPage();
      }}
      disabled={!table.getCanNextPage()}
    >
      Next
    </Button>
  </div>
</div>
