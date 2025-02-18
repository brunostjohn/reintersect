<script lang="ts">
  import { Sidebar } from "@reintersect/ui";
  import { Plus } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import { eden } from "$lib/backendClient";

  const teamsQuery = eden.team.get.createQuery();
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">Teams</Sidebar.GroupLabel>
  <Sidebar.GroupAction title="Add Team">
    <Plus /> <span class="sr-only">Add Team</span>
  </Sidebar.GroupAction>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if $teamsQuery.data}
        {#each $teamsQuery.data as team}
          <TeamsCollapsible name={team.name} emoji={team.emoji} slug={team.slug} />
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
