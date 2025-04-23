<script lang="ts">
  import { eden } from "$lib/backendClient";
  import { MembersTable, membersTableColumns } from "./MembersTable";

  const membersQuery = eden.workspace.members.get.createQuery({});
</script>

{#if $membersQuery.data}
  <MembersTable data={$membersQuery.data} columns={membersTableColumns} />
{/if}
