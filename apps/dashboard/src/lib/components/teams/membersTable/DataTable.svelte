<script lang="ts">
  import {
    getCoreRowModel,
    type PaginationState,
    getPaginationRowModel,
  } from "@tanstack/table-core";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { Debounced } from "runed";
  import { useSession } from "$lib/hooks";
  import { membersTableColumns } from "./index";
  import InvitePopover from "./InviteMemberPopover.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { circleMembers } from "@reintersect/backend/zeroSchema";

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, 200);

  const { slug }: DataTableProps = $props();

  const session = useSession();
  const zeroQuery = useZeroQuery(() =>
    circleMembers(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      { circleSlug: slug, searchValue: debouncedSearchValue.current.trim() }
    )
  );

  type DataTableProps = {
    slug: string;
  };

  let pagination = $state<PaginationState>({ pageIndex: 0, pageSize: 5 });

  const columns = $derived(
    membersTableColumns(slug, pagination.pageSize, pagination.pageIndex + 1)
  );

  const table = $derived(
    createSvelteTable({
      get data() {
        return zeroQuery.current.filter((member) => member?.member?.user) ?? [];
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
      state: {
        get pagination() {
          return pagination;
        },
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
        disabled={!zeroQuery.current}
      />
      <InvitePopover
        disabled={!zeroQuery.current}
        {slug}
        limit={pagination.pageSize}
        page={pagination.pageIndex + 1}
      />
    </div>
  </div>
  <div class="rounded-md border">
    {#if !zeroQuery.isFetching && zeroQuery.current}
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
      onclick={() => table.previousPage()}
      disabled={!table.getCanPreviousPage()}
    >
      Previous
    </Button>
    <Button
      variant="outline"
      size="sm"
      onclick={() => table.nextPage()}
      disabled={!table.getCanNextPage()}
    >
      Next
    </Button>
  </div>
</div>
