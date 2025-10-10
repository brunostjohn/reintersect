<script lang="ts">
  import { Sidebar, Dialog, Skeleton, Tooltip, mergeProps } from "@reintersect/ui";
  import { Plus } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import TeamsForm from "./TeamsForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { myCircles, meMember, notifications } from "@reintersect/backend/zeroSchema";
  import TeamsEmptyState from "./TeamsEmptyState.svelte";

  const teamsQuery = useZeroQuery((auth) => myCircles(auth));
  const notificationsQuery = useZeroQuery((auth) => notifications(auth, { isRead: false }));

  const counts = $derived(
    notificationsQuery.current
      .filter(({ isRead }) => !isRead)
      .filter(({ data: { tags } = { tags: [] } }) => (tags as string[])?.includes("circles"))
      .reduce(
        (acc, { data: { circleId } = { circleId: undefined } }) => {
          if (circleId) {
            acc[circleId as string] = (acc[circleId as string] || 0) + 1;
          }
          return acc;
        },
        {} as Record<string, number>
      )
  );

  const meMemberQuery = useZeroQuery((auth) => meMember(auth));

  let createNewOpen = $state(false);
</script>

<Sidebar.Group class="desktop:no-drag">
  <Sidebar.GroupLabel class="font-semibold uppercase">Circles</Sidebar.GroupLabel>
  {#if meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"}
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
      {#if teamsQuery.current}
        {#each teamsQuery.current as { id, team } (id)}
          {#if team}
            <TeamsCollapsible
              name={team.name}
              emoji={team.emoji}
              slug={team.slug}
              notificationCount={counts?.[team.id] ?? 0}
            />
          {/if}
        {:else}
          <TeamsEmptyState
            isAdmin={meMemberQuery.current?.role === "admin" ||
              meMemberQuery.current?.role === "owner"}
            onClickCreateCircle={() => (createNewOpen = true)}
          />
        {/each}
      {:else}
        {#each Array(2) as _, i (i)}
          <div class="flex flex-row gap-1 px-1 py-1.5">
            <Skeleton class="ml-1 h-4 w-4" />
            <Skeleton class="h-4 w-full" />
          </div>
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
