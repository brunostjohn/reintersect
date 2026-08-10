<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn, mergeProps, Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import {
    CreateCircle,
    TeamsCollapsible,
    TeamsEmptyState,
    TeamsError,
    TeamsSkeleton,
  } from "$lib/components/ui/sidebar/teams";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, useUnreadCounts } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  const teamsQuery = useZeroQuery(() => queries.circles.myCircles());
  const unread = useUnreadCounts();
  const counts = $derived(unread.circleCounts);

  const orgPermissions = useOrgPermissions();

  let createNewOpen = $state(false);

  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<Sidebar.Group {...testIdProps("circlesSidebar")}>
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
              teamId={team.id}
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
