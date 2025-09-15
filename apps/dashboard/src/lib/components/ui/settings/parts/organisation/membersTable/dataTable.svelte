<script lang="ts">
  import {
    getCoreRowModel,
    getPaginationRowModel,
    type PaginationState,
  } from "@tanstack/table-core";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { Debounced } from "runed";
  import { useSession } from "$lib/hooks";
  import InvitePopover from "./invitePopover.svelte";
  import { membersTableColumns } from "./index";
  import { useZeroQuery } from "$lib/components/zero";
  import { orgMembers } from "@reintersect/backend/zeroSchema";

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, 200);

  let pagination = $state<PaginationState>({ pageIndex: 0, pageSize: 5 });
  const session = useSession();
  const membersQuery = useZeroQuery(() =>
    orgMembers(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId ?? "",
      },
      { search: debouncedSearchValue.current.trim() }
    )
  );

  const columns = $derived(
    membersTableColumns(
      pagination.pageSize,
      pagination.pageIndex + 1,
      debouncedSearchValue.current.trim()
    )
  );

  const table = $derived(
    createSvelteTable({
      get data() {
        return membersQuery.current?.filter((member) => member?.user) ?? [];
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
    })
  );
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
    {#if !membersQuery.isFetching && membersQuery.current}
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
      <div class="text-muted-foreground flex flex-col items-center gap-1 p-4">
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
