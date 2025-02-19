<script lang="ts">
  import { Sidebar, Dialog, Skeleton, Tooltip, mergeProps } from "@reintersect/ui";
  import { Plus } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import { eden } from "$lib/backendClient";
  import TeamsForm from "./TeamsForm.svelte";

  const teamsQuery = eden.team.get.createQuery(undefined, { refetchInterval: 5000 });

  let createNewOpen = $state(false);
</script>

<Sidebar.Group>
  <Sidebar.GroupLabel class="font-semibold uppercase">Teams</Sidebar.GroupLabel>
  <Dialog.Root bind:open={createNewOpen}>
    <Dialog.Trigger>
      {#snippet child({ props: dialogProps })}
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props: tooltipProps })}
              <Sidebar.GroupAction {...mergeProps(dialogProps, tooltipProps)} title="Add Team">
                <Plus /> <span class="sr-only">Create New Team</span>
              </Sidebar.GroupAction>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>Create a new team</Tooltip.Content>
        </Tooltip.Root>
      {/snippet}
    </Dialog.Trigger>
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>Create New Team</Dialog.Title>
        <Dialog.Description>Create a new space for your team to collaborate.</Dialog.Description>
      </Dialog.Header>
      <TeamsForm onCancel={() => (createNewOpen = false)} />
    </Dialog.Content>
  </Dialog.Root>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if $teamsQuery.data}
        {#each $teamsQuery.data as team}
          <TeamsCollapsible name={team.name} emoji={team.emoji} slug={team.slug} />
        {/each}
      {:else}
        {#each Array(2) as _}
          <div class="flex flex-row gap-1 px-1 py-1.5">
            <Skeleton class="ml-1 h-4 w-4" />
            <Skeleton class="h-4 w-full" />
          </div>
        {/each}{/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
