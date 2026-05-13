<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { queries } from "@reintersect/backend/zero";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import {
    getCoreRowModel,
    getPaginationRowModel,
    type PaginationState,
  } from "@tanstack/table-core";
  import { Debounced } from "runed";
  import InvitePopover from "$lib/components/teams/membersTable/InviteMemberPopover.svelte";
  import { membersTableColumns } from "$lib/components/teams/membersTable/index";
  import { useZeroQuery } from "$lib/components/zero";

  const SEARCH_DEBOUNCE_MS = 200;
  const USERS_PER_PAGE = 10;

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, SEARCH_DEBOUNCE_MS);

  const { slug }: DataTableProps = $props();

  const thisCircleQuery = useZeroQuery(() =>
    queries.circles.thisCircle({
      circleSlug: slug,
    }),
  );

  const meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: slug }));

  const zeroQuery = useZeroQuery(() =>
    queries.circles.members({
      circleSlug: slug,
      searchValue: debouncedSearchValue.current.trim() || undefined,
    }),
  );

  type CircleMember = QueryResultType<typeof queries.circles.members>[number];

  const compareMembers = (a: CircleMember, b: CircleMember) => {
    if (a.memberId === meMemberQuery.current?.memberId) return -1;
    if (b.memberId === meMemberQuery.current?.memberId) return 1;

    return (a.member?.user?.name ?? "").localeCompare(b.member?.user?.name ?? "", undefined, {
      sensitivity: "base",
    });
  };

  const members = $derived.by(() => {
    const fetchedMembers = zeroQuery.current?.filter((member) => member?.member?.user) ?? [];
    const sortedMembers = fetchedMembers.toSorted(compareMembers);

    return sortedMembers;
  });

  type DataTableProps = {
    slug: string;
  };

  let pagination = $state<PaginationState>({ pageIndex: 0, pageSize: USERS_PER_PAGE });

  const columns = $derived(
    membersTableColumns(
      slug,
      thisCircleQuery.current?.visibility ?? "public",
      meMemberQuery.current?.role ?? "member",
    ),
  );

  const table = createSvelteTable({
    get data() {
      return members;
    },
    get columns() {
      return columns;
    },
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
  });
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
      {#if thisCircleQuery.current?.visibility === "private"}
        <InvitePopover disabled={!zeroQuery.current} {slug} />
      {/if}
    </div>
  </div>
  <div class="rounded-md border">
    {#if zeroQuery.current}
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
