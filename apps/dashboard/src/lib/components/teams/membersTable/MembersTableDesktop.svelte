<script lang="ts">
  import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
  import type { CircleMember } from "$lib/components/teams/membersTable/types";
  import { m } from "@reintersect/copy/messages";
  import { createSvelteTable, FlexRender, Table } from "@reintersect/ui";
  import { getCoreRowModel } from "@tanstack/table-core";
  import { membersTableColumns } from "$lib/components/teams/membersTable/index";

  interface Props {
    members: CircleMember[];
    myRole: TeamRole;
    slug: string;
    visibility: TeamVisibility;
  }

  const { members, myRole, slug, visibility }: Props = $props();

  const columnWidthClass = (columnId: string) => {
    switch (columnId) {
      case "user":
        return "w-40";
      case "role":
        return "w-44";
      case "actions":
        return "w-[4.5rem]";
      default:
        return "w-auto";
    }
  };

  const columns = $derived(membersTableColumns(slug, visibility, myRole));
  const table = createSvelteTable({
    get data() {
      return members;
    },
    get columns() {
      return columns;
    },
    getCoreRowModel: getCoreRowModel(),
  });
</script>

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  <Table.Root class="table-fixed">
    <colgroup>
      {#each table.getVisibleLeafColumns() as column (column.id)}
        <col class={columnWidthClass(column.id)}>
      {/each}
    </colgroup>
    <Table.Header>
      {#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
        <Table.Row>
          {#each headerGroup.headers as header (header.id)}
            <Table.Head class="h-10 px-5 text-xs font-medium">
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
        <Table.Row
          data-state={row.getIsSelected() && "selected"}
          class="border-border/40 hover:bg-accent/25"
        >
          {#each row.getVisibleCells() as cell (cell.id)}
            <Table.Cell class="truncate px-5 py-3 text-[13px]">
              <FlexRender content={cell.column.columnDef.cell} context={cell.getContext()} />
            </Table.Cell>
          {/each}
        </Table.Row>
      {:else}
        <Table.Row>
          <Table.Cell colspan={columns.length} class="h-24 text-center"
            >{m.common_feedback_no_results()}</Table.Cell
          >
        </Table.Row>
      {/each}
    </Table.Body>
  </Table.Root>
</div>
