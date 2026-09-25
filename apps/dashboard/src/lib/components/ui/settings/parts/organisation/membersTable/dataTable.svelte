<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import {
    getCoreRowModel,
    getPaginationRowModel,
    type PaginationState,
  } from "@tanstack/table-core";
  import { Debounced } from "runed";
  import { membersTableColumns } from "$lib/components/ui/settings/parts/organisation/membersTable/columns";
  import InvitePopover from "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const SEARCH_DEBOUNCE_MS = 200;
  const USERS_PER_PAGE = 10;

  let searchValue = $state("");
  const debouncedSearchValue = new Debounced(() => searchValue, SEARCH_DEBOUNCE_MS);

  let pagination = $state<PaginationState>({ pageIndex: 0, pageSize: USERS_PER_PAGE });

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const membersQuery = useZeroQuery(() =>
    queries.orgs.orgMembers({
      search: debouncedSearchValue.current.trim() || undefined,
    }),
  );

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];

  const compareMembers = (a: OrgMember, b: OrgMember) => {
    if (a.id === meMemberQuery.current?.id) return -1;
    if (b.id === meMemberQuery.current?.id) return 1;

    return (a.user?.name ?? "").localeCompare(b.user?.name ?? "", undefined, {
      sensitivity: "base",
    });
  };

  const members = $derived.by(() => {
    const fetchedMembers = membersQuery.current?.filter((member) => member?.user) ?? [];
    const sortedMembers = fetchedMembers.toSorted(compareMembers);

    return sortedMembers;
  });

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
        placeholder={m.settings_workspace_members_filter_placeholder()}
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
              <Table.Cell colspan={columns.length} class="h-24 text-center">
                {m.common_feedback_no_results()}
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    {:else}
      <div class="flex flex-col items-center gap-1 p-4 text-muted-foreground">
        <LoaderCircle class="animate-spin" />
        <p>{m.settings_workspace_members_fetching()}</p>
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
      {m.common_actions_previous()}
    </Button>
    <Button
      variant="outline"
      size="sm"
      onclick={() => {
        table.nextPage();
      }}
      disabled={!table.getCanNextPage()}
    >
      {m.common_actions_next()}
    </Button>
  </div>
</div>
