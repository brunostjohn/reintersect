<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { WorkspaceMemberDetails } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, createSvelteTable, FlexRender, Input, Table } from "@reintersect/ui";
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
  import DeleteMemberDialog from "./deleteMemberDialog.svelte";
  import MemberDrawer from "./MemberDrawer.svelte";
  import MembersTableMobile from "./MembersTableMobile.svelte";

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

  let selectedMemberSnapshot = $state<WorkspaceMemberDetails>();
  let memberDrawerOpen = $state(false);
  const selectedMember = $derived(
    members.find((member) => member.id === selectedMemberSnapshot?.id) ?? selectedMemberSnapshot,
  );

  let removalTarget = $state<WorkspaceMemberDetails>();
  let removeOpen = $state(false);
  const columns = membersTableColumns((member) => {
    removalTarget = member;
    removeOpen = true;
  });
  const table = createSvelteTable({
    getRowId: (row) => row.id,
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

<div class="@container">
  <div class="w-full">
    <div class="flex min-w-0 items-center gap-2 pb-4">
      <Input
        placeholder={m.settings_workspace_members_filter_placeholder()}
        class="min-w-0 max-w-sm"
        bind:value={searchValue}
        disabled={!membersQuery.current}
      />
      <InvitePopover disabled={!membersQuery.current} />
    </div>
  </div>
  <div class="rounded-md border">
    {#if membersQuery.error && !membersQuery.current?.length}
      <p role="alert" class="p-4 text-sm text-muted-foreground">
        {m.common_feedback_check_connection_then_try_again()}
      </p>
    {:else if membersQuery.current}
      <div class="@2xl:hidden">
        <MembersTableMobile
          members={table.getRowModel().rows.map((row) => row.original)}
          onSelect={(member) => {
          selectedMemberSnapshot = member;
          memberDrawerOpen = true;
        }}
        />
      </div>
      <div class="hidden @2xl:block">
        <Table.Root class="table-fixed">
          <Table.Header>
            {#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
              <Table.Row>
                {#each headerGroup.headers as header (header.id)}
                  <Table.Head
                    class={cn({ "w-16": header.column.id === "actions", "hidden truncate @2xl:table-cell": ["email", "role"].includes(header.column.id) })}
                  >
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
                  <Table.Cell
                    class={cn("min-w-0", { "w-16 align-top": cell.column.id === "actions", "hidden truncate @2xl:table-cell": ["email", "role"].includes(cell.column.id) })}
                  >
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
      </div>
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

{#if selectedMember}
  {#key selectedMember.id}
    <MemberDrawer member={selectedMember} bind:open={memberDrawerOpen} />
  {/key}
{/if}

{#if removalTarget}
  {#key removalTarget.id}
    <DeleteMemberDialog member={removalTarget} bind:open={removeOpen} />
  {/key}
{/if}
