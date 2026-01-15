<script lang="ts">
  import { Sidebar, Dialog, Skeleton } from "@reintersect/ui";
  import { Plus } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import TeamsForm from "./TeamsForm.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import TeamsEmptyState from "./TeamsEmptyState.svelte";
  import { testIdProps } from "$lib/utils";

  const teamsQuery = useZeroQuery((ctx) => queries.circles.myCircles({ memberId: ctx.memberId }));
  const notificationsQuery = useZeroQuery((ctx) =>
    queries.notifications({ memberId: ctx.memberId, isRead: false })
  );

  const counts = $derived(
    notificationsQuery.current
      ?.filter(({ isRead }) => !isRead)
      .filter(({ data: { tags } = { tags: [] } }) => (tags as string[])?.includes("circles"))
      .reduce(
        (acc, { data: { circleId } = { circleId: undefined } }) => {
          if (circleId) {
            acc[circleId as string] = (acc[circleId as string] || 0) + 1;
          }
          return acc;
        },
        {} as Record<string, number>
      ) ?? {}
  );

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));

  let createNewOpen = $state(false);
</script>

<Sidebar.Group class="desktop:no-drag" {...testIdProps("circlesSidebar")}>
  <Sidebar.GroupLabel class="font-semibold uppercase">Circles</Sidebar.GroupLabel>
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
        {#if meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner"}
          <Dialog.Root bind:open={createNewOpen}>
            {#if (teamsQuery.current?.length ?? 0) > 0}
              <Dialog.Trigger>
                {#snippet child({ props: dialogProps })}
                  <Sidebar.MenuItem>
                    <Sidebar.MenuButton
                      {...dialogProps}
                      class="text-muted-foreground hover:text-primary"
                    >
                      <Plus />
                      <span>Create new circle</span>
                    </Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                {/snippet}
              </Dialog.Trigger>
            {/if}
            <Dialog.Content onCloseAutoFocus={(e) => e.preventDefault()}>
              <Dialog.Header>
                <Dialog.Title>Create new circle</Dialog.Title>
                <Dialog.Description
                  >Create a new circle for your team to collaborate in.</Dialog.Description
                >
              </Dialog.Header>
              <TeamsForm onCancel={() => (createNewOpen = false)} />
            </Dialog.Content>
          </Dialog.Root>
        {/if}
      {:else}
        {#each Array(2) as _, i (i)}
          <div class="flex flex-row gap-1 px-1 py-1.5" {...testIdProps("circleSkeleton")}>
            <Skeleton class="ml-1 h-4 w-4" />
            <Skeleton class="h-4 w-full" />
          </div>
        {/each}
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
