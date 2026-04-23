<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { queries } from "@reintersect/backend/zero";
  import { cn, mergeProps, Sidebar } from "@reintersect/ui";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import {
    CreateCircle,
    TeamsCollapsible,
    TeamsEmptyState,
    TeamsError,
    TeamsSkeleton,
  } from "$lib/components/ui/sidebar/teams";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  const teamsQuery = useZeroQuery(() => queries.circles.myCircles());
  const notificationsQuery = useZeroQuery(() =>
    queries.notifications.paginated({
      isRead: false,
      isArchived: false,
      dir: "backward",
      limit: 100,
    }),
  );

  const counts = $derived(
    notificationsQuery.current
      ?.filter(({ isRead }) => !isRead)
      // @ts-expect-error - these attrs are just generic json, we ball
      .filter(({ data: { tags } = { tags: [] } }) => (tags as string[])?.includes("circles"))
      .reduce(
        // @ts-expect-error - these attrs are just generic json, we ball
        (acc, { data: { circleId } = { circleId: undefined } }) => {
          if (circleId) {
            acc[circleId as string] = (acc[circleId as string] || 0) + 1;
          }
          return acc;
        },
        {} as Record<string, number>,
      ) ?? {},
  );

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  let createNewOpen = $state(false);

  const isAdmin = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner",
  );
</script>

<Sidebar.Group class="desktop:no-drag" {...testIdProps("circlesSidebar")}>
  <Sidebar.GroupLabel>
    {#snippet child({ props })}
      <div
        {...mergeProps(props, {
          class: cn(
            props.class as string | undefined,
            "flex w-full min-w-0 items-center justify-start gap-2 font-semibold uppercase",
          ),
        })}
      >
        <span>Circles</span>
        {#if teamsQuery.incompleteWithData}
          <StaggeredShow delay={300}>
            <LoaderCircle
              class="size-3.5 shrink-0 animate-spin text-muted-foreground"
              aria-label="Loading circles"
            />
          </StaggeredShow>
        {/if}
      </div>
    {/snippet}
  </Sidebar.GroupLabel>
  <Sidebar.GroupContent>
    <Sidebar.Menu>
      {#if teamsQuery.error}
        <TeamsError onRetry={() => teamsQuery.refetch()} />
      {:else if teamsQuery.notFound}
        <TeamsEmptyState {isAdmin} onClickCreateCircle={() => (createNewOpen = true)} />
        {#if isAdmin}
          <CreateCircle bind:open={createNewOpen} />
        {/if}
      {:else if teamsQuery.current?.length}
        {#each teamsQuery.current as { id, team } (id)}
          {#if team}
            <TeamsCollapsible
              name={team.name}
              emoji={team.emoji}
              slug={team.slug}
              notificationCount={counts?.[team.id] ?? 0}
              visibility={team.visibility}
            />
          {/if}
        {/each}
        {#if isAdmin}
          <CreateCircle bind:open={createNewOpen} showMenuTrigger={true} />
        {/if}
      {:else}
        <TeamsSkeleton />
      {/if}
    </Sidebar.Menu>
  </Sidebar.GroupContent>
</Sidebar.Group>
