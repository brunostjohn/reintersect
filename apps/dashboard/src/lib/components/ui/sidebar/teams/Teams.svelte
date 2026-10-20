<script lang="ts">
  import Eye from "@lucide/svelte/icons/eye";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, Sidebar } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { teamMemberReadState } from "@reintersect/zero/helpers";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useCircleDiscover } from "$lib/components/circlesAll/circleDiscover.svelte";
  import {
    hasHiddenNews,
    isPeekable,
    isPinned,
    joinedNothing,
    PIN_ORDER,
    sidebarCircles,
    sidebarPeeks,
  } from "$lib/components/circlesAll/circleRanking";
  import { useCircleSignals } from "$lib/components/circlesAll/circleSignals.svelte";
  import { externalFilterFrom } from "$lib/components/circlesAll/circlesAllUrl";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import SidebarSeeMoreRow from "$lib/components/ui/sidebar/SidebarSeeMoreRow.svelte";
  import { SidebarCarry } from "$lib/components/ui/sidebar/sidebarCarry.svelte";
  import {
    SidebarRanking,
    useSidebarRankingPaused,
  } from "$lib/components/ui/sidebar/sidebarRanking.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { useOrgPermissions, useUnreadCounts } from "$lib/hooks";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import CirclesAllPrefetch from "$lib/prefetches/CirclesAllPrefetch.svelte";
  import CreateCircle from "./CreateCircle.svelte";
  import PinnedCircles from "./PinnedCircles.svelte";
  import { PinnedCircleDnd } from "./pinnedCircleDnd.svelte";
  import TeamsCollapsible from "./TeamsCollapsible.svelte";
  import TeamsEmptyState from "./TeamsEmptyState.svelte";
  import TeamsError from "./TeamsError.svelte";
  import TeamsSkeleton from "./TeamsSkeleton.svelte";

  const circles = useCircleSignals();
  const unread = useUnreadCounts();
  const lists = useCircleLists();
  const orgPermissions = useOrgPermissions();

  let createNewOpen = $state(false);

  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const counts = $derived(unread.circleCounts);
  const signalsById = $derived(new Map(circles.signals.map((signal) => [signal.teamId, signal])));
  const membershipKey = $derived(
    circles.signals
      .map(
        ({ teamId, joined, pinPosition, muted }) => `${teamId}:${joined}:${pinPosition}:${muted}`,
      )
      .sort()
      .join("|"),
  );
  const pinned = $derived(
    Array.sort(
      Array.filter(circles.signals, (signal) => !signal.team.external && isPinned(signal)),
      PIN_ORDER,
    ),
  );
  const pinnedDnd = new PinnedCircleDnd(() => pinned);
  const ranked = new SidebarRanking({
    paused: useSidebarRankingPaused(),
    rows: () =>
      sidebarCircles({
        signals: circles.signals,
        now: circles.now,
        currentTeamId: undefined,
        activeHidden: false,
      }).active,
  });
  const nothingJoined = $derived(circles.signals.length > 0 && joinedNothing(circles.signals));
  const discover = useCircleDiscover(() => ({
    signals: circles.signals,
    now: circles.now,
    enabled: nothingJoined,
  }));
  const rankedPeeks = $derived.by(() => {
    void membershipKey;
    void discover.infos.size;

    return untrack(() =>
      nothingJoined
        ? sidebarPeeks({
            signals: circles.signals,
            currentTeamId: undefined,
            order: discover.order,
          })
        : [],
    );
  });
  const live = (rows: ReadonlyArray<{ readonly teamId: string }>) =>
    Array.filterMap(rows, ({ teamId }) => Option.fromNullable(signalsById.get(teamId)));
  const activeCarry = new SidebarCarry({
    rows: () =>
      lists.activeHidden
        ? []
        : Array.filter(
            live(ranked.rows),
            (signal) =>
              !(isPinned(signal) || signal.team.external) && (signal.joined || !nothingJoined),
          ),
    pool: () =>
      circles.signals.filter(
        (signal) =>
          !(signal.team.external || isPinned(signal)) && (signal.joined || !nothingJoined),
      ),
    currentId: () => circles.currentTeamId,
    key: (signal) => signal.teamId,
  });
  const peekCarry = new SidebarCarry({
    rows: () => live(rankedPeeks),
    pool: () => (nothingJoined ? circles.signals.filter(isPeekable) : []),
    currentId: () => circles.currentTeamId,
    key: (signal) => signal.teamId,
  });
  const active = $derived(activeCarry.rows);
  const peeks = $derived(peekCarry.rows);
  const shownTeamIds = $derived(
    new Set([...pinned, ...active, ...peeks].map(({ teamId }) => teamId)),
  );
  const hasMoreCircles = $derived(
    circles.signals.some(({ teamId, team }) => !(team.external || shownTeamIds.has(teamId))),
  );
  const hiddenNews = $derived(
    hasHiddenNews({
      signals: circles.signals,
      shownTeamIds: [...active, ...peeks].map(({ teamId }) => teamId),
      external: false,
    }),
  );
  const join = useZeroMutation(() => ({
    mutator: mutators.circleMembership.join,
    errorMessage: m.circles_join_failed(),
    key: (args: { teamId: string }) => args.teamId,
  }));
  const hasCircles = $derived(circles.signals.some(({ team }) => !team.external));
  const allCirclesHref = resolve("/circles/all");

  const toggleActive = () => {
    const hidden = !lists.activeHidden;

    lists.setActiveHidden(hidden);
    analytics.capture("sidebar_active_toggled", { hidden });
  };
</script>

<SidebarSection
  sectionKey="circles"
  label={m.common_labels_circles()}
  loading={circles.incompleteWithData}
  loadingLabel={m.sidebar_circles_loading()}
  testId="circlesSidebar"
>
  {#snippet actions()}
    {#if isAdmin}
      <CreateCircle bind:open={createNewOpen} showMenuTrigger headerTrigger />
    {/if}
  {/snippet}
  <Sidebar.Menu {@attach pinnedDnd.gaps}>
    {#if circles.error}
      <TeamsError onRetry={() => circles.refetch()} />
    {:else if hasCircles || pinned.length > 0}
      <PinnedCircles dnd={pinnedDnd} {counts} />
      {#each active as signal (signal.teamId)}
        {@const { membership, team } = signal}
        <TeamsCollapsible
          isOwner={membership.role === "owner"}
          {team}
          {...teamMemberReadState(membership)}
          notificationMode={membership.notificationMode}
          notificationsMutedAt={membership.notificationsMutedAt}
          notificationsMutedUntil={membership.notificationsMutedUntil}
          notificationCount={counts[team.id] ?? 0}
        />
      {/each}
      {#each peeks as signal (signal.teamId)}
        {@const { membership, team } = signal}
        <TeamsCollapsible
          isOwner={membership.role === "owner"}
          {team}
          {...teamMemberReadState(membership)}
          notificationMode={membership.notificationMode}
          notificationsMutedAt={membership.notificationsMutedAt}
          notificationsMutedUntil={membership.notificationsMutedUntil}
          notificationCount={0}
          joinPending={join.isPendingFor(team.id)}
          onJoin={() => void join.mutate({ teamId: team.id })}
        />
      {/each}
      {#if hasMoreCircles}
        <SidebarSeeMoreRow
          href={allCirclesHref}
          label={m.sidebar_circles_see_more()}
          active={page.url.pathname === allCirclesHref && !externalFilterFrom(page.url.searchParams)}
          newsLabel={hiddenNews ? m.circles_sidebar_hidden_activity() : undefined}
          menuLabel={m.circles_sidebar_all_circles_options()}
          testId="allCirclesRow"
        >
          {#snippet menu()}
            <DropdownContextMenu.Item onSelect={toggleActive}>
              {#if lists.activeHidden}
                <Eye class="mr-2 size-4" />
                <span>{m.circles_sidebar_show_active()}</span>
              {:else}
                <EyeOff class="mr-2 size-4" />
                <span>{m.circles_sidebar_hide_active()}</span>
              {/if}
            </DropdownContextMenu.Item>
          {/snippet}
          {#snippet prefetch()}
            <CirclesAllPrefetch signals={circles.signals} />
          {/snippet}
        </SidebarSeeMoreRow>
      {/if}
    {:else if circles.notFound || !circles.loading}
      <TeamsEmptyState {isAdmin} onClickCreateCircle={() => (createNewOpen = true)} />
    {:else}
      <TeamsSkeleton />
    {/if}
  </Sidebar.Menu>
</SidebarSection>
