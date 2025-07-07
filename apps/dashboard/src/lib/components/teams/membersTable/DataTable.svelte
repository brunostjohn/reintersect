<script lang="ts">
  import { getCoreRowModel, type PaginationState } from "@tanstack/table-core";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { Debounced } from "runed";
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { membersTableColumns } from "./index";
  import InvitePopover from "./InviteMemberPopover.svelte";
  import { createQuery } from "@tanstack/svelte-query";

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, 200);

  const pagination = $state<PaginationState>({ pageIndex: 0, pageSize: 5 });
  const membersOptions = $derived(
    queries.team({ slug: slug }).members.get.queryOptions({
      query: {
        limit: pagination.pageSize,
        page: pagination.pageIndex + 1,
        search: debouncedSearchValue.current.trim(),
      },
      params: { slug },
    })
  );
  const membersQuery = createQuery(reactiveQueryArgs(() => membersOptions));

  type DataTableProps = {
    slug: string;
  };

  const { slug }: DataTableProps = $props();

  const columns = $derived(
    membersTableColumns(slug, pagination.pageSize, pagination.pageIndex + 1)
  );

  const table = $derived(
    createSvelteTable({
      get data() {
        return $membersQuery.data?.members ?? [];
      },
      columns,
      getCoreRowModel: getCoreRowModel(),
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
        disabled={!$membersQuery.data}
      />
      <InvitePopover
        disabled={!$membersQuery.data}
        {slug}
        limit={pagination.pageSize}
        page={pagination.pageIndex + 1}
      />
    </div>
  </div>
  <div class="rounded-md border">
    {#if $membersQuery.data}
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
        pagination.pageIndex -= 1;
      }}
      disabled={pagination.pageIndex < 1}
    >
      Previous
    </Button>
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        pagination.pageIndex += 1;
      }}
      disabled={!$membersQuery.data?.hasNext}
    >
      Next
    </Button>
  </div>
</div>
