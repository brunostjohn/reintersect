<script lang="ts">
  import { Sidebar, Dialog, Skeleton, Tooltip, mergeProps } from "@reintersect/ui";
  import { Plus, Shapes } from "@reintersect/ui/icons";
  import { createQuery } from "@tanstack/svelte-query";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import { eden } from "$lib/backendClient";
  import TeamsForm from "./TeamsForm.svelte";
  import { auth } from "$lib/authClient";

  const teamsQuery = eden.team.get.createQuery({ params: {} }, { refetchInterval: 5000 });

  const hasCreateCirclePermissionQuery = createQuery({
    queryKey: ["hasCreateCirclePermission", "session"],
    queryFn: async () => {
      const { data } = await auth.organization.hasPermission({
        permission: {
          circle: ["create"],
        },
      });

      return data?.success ?? false;
    },
  });

  let createNewOpen = $state(false);
</script>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupLabel class="font-semibold uppercase">Circles</Sidebar.GroupLabel>
  {#if $hasCreateCirclePermissionQuery.data}
    <Dialog.Root bind:open={createNewOpen}>
      <Dialog.Trigger>
        {#snippet child({ props: dialogProps })}
          <Tooltip.Root delayDuration={700}>
            <Tooltip.Trigger>
              {#snippet child({ props: tooltipProps })}
                <Sidebar.GroupAction {...mergeProps(dialogProps, tooltipProps)} title="Add Circle">
                  <Plus /> <span class="sr-only">Create New Circle</span>
                </Sidebar.GroupAction>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>Create a new Circle</Tooltip.Content>
          </Tooltip.Root>
        {/snippet}
      </Dialog.Trigger>
      <Dialog.Content onCloseAutoFocus={(e) => e.preventDefault()}>
        <Dialog.Header>
          <Dialog.Title>Create New Circle</Dialog.Title>
          <Dialog.Description>Create a new circle for your team to collaborate.</Dialog.Description>
        </Dialog.Header>
        <TeamsForm onCancel={() => (createNewOpen = false)} />
      </Dialog.Content>
    </Dialog.Root>
  {/if}
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if $teamsQuery.data}
        {#each $teamsQuery.data as team (team.id)}
          <TeamsCollapsible name={team.name} emoji={team.emoji} slug={team.slug} />
        {:else}
          <div
            class="mx-2 p-4 rounded-md text-muted-foreground flex items-center flex-col justify-center border gap-2"
          >
            <Shapes />
            <p class="text-xs text-center">No circles yet. Why not create one?</p>
          </div>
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
