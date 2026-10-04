<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useConnectFlag } from "$lib/components/connect/useConnectFlag.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, useUnreadCounts } from "$lib/hooks";
  import CreateCircle from "./CreateCircle.svelte";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  const membershipsQuery = useZeroQuery(() => queries.circles.myCircles());
  const connectedQuery = useZeroQuery(() => queries.connect.mine());
  const unread = useUnreadCounts();
  const orgPermissions = useOrgPermissions();
  const connectFlag = useConnectFlag();

  const counts = $derived(unread.circleCounts);
  const canCreate = $derived(
    connectFlag.flagValue === true && orgPermissions.hasRole(["admin", "owner"]),
  );
  const rows = $derived(
    connectedQuery.loading
      ? []
      : (membershipsQuery.current ?? []).flatMap((membership) => {
          const { team } = membership;
          if (!team?.external) return [];

          const connectPeer = connectedQuery.current?.find(({ id }) => id === team.id)?.connectPeer;

          return [{ connectPeer, membership, team }];
        }),
  );
</script>

{#if rows.length > 0 || canCreate}
  <SidebarSection
    sectionKey="external"
    label={m.connect_sidebar_section_external()}
    testId="externalSidebar"
  >
    <Sidebar.Menu>
      {#each rows as { connectPeer, membership, team } (membership.id)}
        <TeamsCollapsible
          {connectPeer}
          isOwner={membership.role === "owner"}
          {team}
          lastSeenActivityId={membership.lastSeenActivityId}
          notificationMode={membership.notificationMode}
          notificationsMutedAt={membership.notificationsMutedAt}
          notificationsMutedUntil={membership.notificationsMutedUntil}
          notificationCount={counts[team.id] ?? 0}
        />
      {/each}
      {#if canCreate}
        <CreateCircle external showMenuTrigger />
      {/if}
    </Sidebar.Menu>
  </SidebarSection>
{/if}
