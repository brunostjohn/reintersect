<script lang="ts">
  import { Sidebar, Dialog, Skeleton, Tooltip, mergeProps } from "@reintersect/ui";
  import { Plus, Shapes } from "@reintersect/ui/icons";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import { eden } from "$lib/backendClient";
  import TeamsForm from "./TeamsForm.svelte";
  import { Novu } from "@novu/js";
  import { PUBLIC_NOVU_APPLICATION_ID, PUBLIC_NOVU_DEV_APPLICATION_ID } from "$env/static/public";
  import { dev } from "$app/environment";
  import { createNovuQuery } from "$lib/components/notifications";
  import { useZeroQuery } from "$lib/components/zero";
  import { myCircles, meMember } from "@reintersect/backend/zeroSchema";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";

  const teamsQuery = useZeroQuery((auth) => myCircles(auth));

  const auth = useAuthContext();

  const novuHashQuery = eden.member.novu.get.createQuery();
  const novu = $derived(
    auth.memberId && $novuHashQuery.data?.hash
      ? new Novu({
          subscriber: auth.memberId,
          subscriberHash: $novuHashQuery.data?.hash,
          applicationIdentifier: dev ? PUBLIC_NOVU_DEV_APPLICATION_ID : PUBLIC_NOVU_APPLICATION_ID,
        })
      : undefined
  );

  const novuQuery = createNovuQuery(() => ({
    auth,
    novu,
    snoozed: false,
    archived: false,
    unread: false,
  }));

  const counts = $derived(
    $novuQuery.data?.pages
      ?.flatMap(({ notifications }) => notifications)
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
          <div
            class="mx-2 p-4 rounded-md text-muted-foreground flex items-center flex-col justify-center border gap-2"
          >
            <Shapes />
            <p class="text-xs text-center">No circles yet. Why not create one?</p>
          </div>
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
