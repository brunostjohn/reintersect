<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { teamMemberReadState } from "@reintersect/zero/helpers";
  import { Array, Option } from "effect";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import {
    hasHiddenNews,
    isPinned,
    sidebarExternal,
  } from "$lib/components/circlesAll/circleRanking";
  import { useCircleSignals } from "$lib/components/circlesAll/circleSignals.svelte";
  import {
    EXTERNAL_CIRCLES_SEARCH,
    externalFilterFrom,
  } from "$lib/components/circlesAll/circlesAllUrl";
  import { useConnectFlag } from "$lib/components/connect/useConnectFlag.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import SidebarSeeMoreRow from "$lib/components/ui/sidebar/SidebarSeeMoreRow.svelte";
  import { SidebarCarry } from "$lib/components/ui/sidebar/sidebarCarry.svelte";
  import {
    SidebarRanking,
    useSidebarRankingPaused,
  } from "$lib/components/ui/sidebar/sidebarRanking.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions, useUnreadCounts } from "$lib/hooks";
  import CreateCircle from "./CreateCircle.svelte";
  import PinnedCircles from "./PinnedCircles.svelte";
  import { PinnedCircleDnd } from "./pinnedCircleDnd.svelte";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";

  const circles = useCircleSignals();
  const connectedQuery = useZeroQuery(() => queries.connect.mine());
  const unread = useUnreadCounts();
  const orgPermissions = useOrgPermissions();
  const connectFlag = useConnectFlag();

  const counts = $derived(unread.circleCounts);
  const canCreate = $derived(
    connectFlag.flagValue === true && orgPermissions.hasRole(["admin", "owner"]),
  );
  const signalsById = $derived(new Map(circles.signals.map((signal) => [signal.teamId, signal])));
  const ranked = $derived(sidebarExternal({ signals: circles.signals, currentTeamId: undefined }));
  const ordered = new SidebarRanking({
    paused: useSidebarRankingPaused(),
    rows: () => ranked.top,
  });
  const pinned = $derived(ranked.pinned);
  const pinnedDnd = new PinnedCircleDnd(() => pinned);
  const carried = new SidebarCarry({
    rows: () =>
      Array.filterMap(ordered.rows, ({ teamId }) =>
        Option.filter(
          Option.fromNullable(signalsById.get(teamId)),
          (signal) => signal.team.external && !isPinned(signal),
        ),
      ),
    pool: () => circles.signals.filter((signal) => signal.team.external && !isPinned(signal)),
    currentId: () => circles.currentTeamId,
    key: (signal) => signal.teamId,
  });
  const top = $derived(carried.rows);
  const seeAll = $derived(
    circles.signals.some(
      (signal) =>
        signal.team.external &&
        !isPinned(signal) &&
        !top.some(({ teamId }) => teamId === signal.teamId),
    ),
  );
  const rows = $derived(
    connectedQuery.loading
      ? []
      : Array.filterMap(top, ({ teamId }) =>
          Option.map(Option.fromNullable(signalsById.get(teamId)), (signal) => ({
            signal,
            connectPeer: connectedQuery.current?.find(({ id }) => id === teamId)?.connectPeer,
          })),
        ),
  );
  const hiddenNews = $derived(
    hasHiddenNews({
      signals: circles.signals,
      shownTeamIds: rows.map(({ signal }) => signal.teamId),
      external: true,
    }),
  );
  const allCirclesPath = resolve("/circles/all");
  const seeAllHref = `${allCirclesPath}${EXTERNAL_CIRCLES_SEARCH}`;
</script>

{#if pinned.length > 0 || rows.length > 0 || seeAll || canCreate}
  <SidebarSection
    sectionKey="external"
    label={m.connect_sidebar_section_external()}
    testId="externalSidebar"
  >
    {#snippet actions()}
      {#if canCreate}
        <CreateCircle showMenuTrigger headerTrigger external />
      {/if}
    {/snippet}
    <Sidebar.Menu {@attach pinnedDnd.gaps}>
      <PinnedCircles dnd={pinnedDnd} {counts} />
      {#each rows as { connectPeer, signal } (signal.teamId)}
        {@const { membership, team } = signal}
        <TeamsCollapsible
          {connectPeer}
          isOwner={membership.role === "owner"}
          {team}
          {...teamMemberReadState(membership)}
          notificationMode={membership.notificationMode}
          notificationsMutedAt={membership.notificationsMutedAt}
          notificationsMutedUntil={membership.notificationsMutedUntil}
          notificationCount={counts[team.id] ?? 0}
        />
      {/each}
      {#if seeAll}
        <SidebarSeeMoreRow
          href={seeAllHref}
          label={m.sidebar_circles_see_more()}
          active={page.url.pathname === allCirclesPath && externalFilterFrom(page.url.searchParams)}
          newsLabel={hiddenNews ? m.circles_sidebar_hidden_activity() : undefined}
          testId="externalSeeAllRow"
        />
      {/if}
    </Sidebar.Menu>
  </SidebarSection>
{/if}
