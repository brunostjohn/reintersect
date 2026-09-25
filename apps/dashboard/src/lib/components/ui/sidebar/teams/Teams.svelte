<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import {
    CreateCircle,
    TeamsCollapsible,
    TeamsEmptyState,
    TeamsError,
    TeamsSkeleton,
  } from "$lib/components/ui/sidebar/teams";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, useUnreadCounts } from "$lib/hooks";

  const teamsQuery = useZeroQuery(() => queries.circles.myCircles());
  const unread = useUnreadCounts();
  const counts = $derived(unread.circleCounts);

  const orgPermissions = useOrgPermissions();

  let createNewOpen = $state(false);

  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
</script>

<SidebarSection
  sectionKey="circles"
  label={m.common_labels_circles()}
  loading={teamsQuery.incompleteWithData}
  loadingLabel={m.sidebar_circles_loading()}
  testId="circlesSidebar"
>
  <Sidebar.Menu>
    {#if teamsQuery.error}
      <TeamsError onRetry={() => teamsQuery.refetch()} />
    {:else if teamsQuery.notFound}
      <TeamsEmptyState {isAdmin} onClickCreateCircle={() => (createNewOpen = true)} />
    {:else if teamsQuery.current?.length}
      {#each teamsQuery.current as membership (membership.id)}
        {@const {
            lastSeenActivityId,
            notificationMode,
            notificationsMutedAt,
            notificationsMutedUntil,
            team,
          } = membership}
        {#if team}
          <TeamsCollapsible
            isOwner={membership.role === "owner"}
            {team}
            {lastSeenActivityId}
            {notificationMode}
            {notificationsMutedAt}
            {notificationsMutedUntil}
            notificationCount={counts[team.id] ?? 0}
          />
        {/if}
      {/each}
    {:else}
      <TeamsSkeleton />
    {/if}
    {#if isAdmin}
      <CreateCircle
        bind:open={createNewOpen}
        showMenuTrigger={Boolean(teamsQuery.current?.length)}
      />
    {/if}
  </Sidebar.Menu>
</SidebarSection>
