<script lang="ts">
  import type { CirclesAllSignal } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import CreateCircle from "$lib/components/ui/sidebar/teams/CreateCircle.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import CirclesAllHeader from "./CirclesAllHeader.svelte";
  import CirclesBulkBar from "./CirclesBulkBar.svelte";
  import CirclesDiscoverSection from "./CirclesDiscoverSection.svelte";
  import CirclesLeaveDialog from "./CirclesLeaveDialog.svelte";
  import CirclesListMenu from "./CirclesListMenu.svelte";
  import CirclesSection from "./CirclesSection.svelte";
  import CirclesSkeleton from "./CirclesSkeleton.svelte";
  import { useCircleDiscoverList } from "./circleDiscoverList.svelte";
  import { circlesAllSections } from "./circleRanking";
  import { useCircleSignals } from "./circleSignals.svelte";
  import { searchSignals } from "./circlesAllRows";
  import { externalFilterFrom, searchQueryFrom, withSearchQuery } from "./circlesAllUrl";

  const circles = useCircleSignals();
  const lists = useCircleLists();
  const orgPermissions = useOrgPermissions();
  const connectedQuery = useZeroQuery(() => queries.connect.mine());

  let query = $state(untrack(() => searchQueryFrom(page.url.searchParams)));
  let selecting = $state(false);
  let createOpen = $state(false);
  let leaving = $state.raw<ReadonlyArray<CirclesAllSignal>>([]);
  let leaveOpen = $state(false);
  const selectedIds = new SvelteSet<string>();

  const external = $derived(externalFilterFrom(page.url.searchParams));
  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const discover = useCircleDiscoverList(() => ({ circles, query, enabled: !external }));
  const connectPeers = $derived(
    new Map(
      (connectedQuery.current ?? []).flatMap(({ id, connectPeer }) =>
        connectPeer ? [[id, connectPeer] as const] : [],
      ),
    ),
  );
  const sections = $derived(
    circlesAllSections({
      signals: searchSignals(circles.signals, query),
      now: circles.now,
      externalOnly: external,
    }),
  );
  const signalById = $derived(
    new Map(
      Array.map(
        [...discover.signals, ...circles.signals],
        (signal) => [signal.teamId, signal] as const,
      ),
    ),
  );
  const selected = $derived(
    Array.filterMap([...selectedIds], (teamId) => Option.fromNullable(signalById.get(teamId))),
  );
  const counts = $derived({
    all: circles.signals.length,
    external: circles.signals.filter(({ team }) => team.external).length,
  });
  const hasCircles = $derived((external ? counts.external : counts.all) > 0);

  const setQuery = (next: string) => {
    query = next;
    replaceState(withSearchQuery(page.url, next), page.state);
  };

  const toggleSelect = (teamId: string) => {
    if (selectedIds.has(teamId)) selectedIds.delete(teamId);
    else selectedIds.add(teamId);
  };

  const finishSelecting = () => {
    selecting = false;
    selectedIds.clear();
  };

  const toggleSelecting = () => {
    if (selecting) finishSelecting();
    else selecting = true;
  };

  const requestLeave = (signal: CirclesAllSignal) => {
    leaving = [signal];
    leaveOpen = true;
  };
</script>

{#if isAdmin}
  <CreateCircle bind:open={createOpen} />
{/if}

<CirclesLeaveDialog signals={leaving} bind:open={leaveOpen} />

<div class={cn("p-4 sm:p-6 lg:p-8 xl:p-16", selecting && "max-md:pb-24")}>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 lg:gap-8">
    <CirclesAllHeader
      {external}
      {counts}
      {query}
      {selecting}
      showSelect={hasCircles}
      showCreate={isAdmin}
      onQueryChange={setQuery}
      onToggleSelecting={toggleSelecting}
      onCreate={() => (createOpen = true)}
    />

    {#if circles.error}
      <div class="flex flex-col items-start gap-3 text-sm text-muted-foreground" role="alert">
        <p class="flex items-center gap-2">
          <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          {m.circles_all_load_failed()}
        </p>
        <Button variant="secondary" onclick={() => circles.refetch()}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if !circles.loading && (sections.length > 0 || discover.shown)}
      <CirclesListMenu onLeaveRequest={requestLeave}>
        {#snippet children(menuProps)}
          <div {...menuProps} class="flex flex-col gap-6">
            {#each sections as section (section.key)}
              <CirclesSection
                sectionKey={section.key}
                signals={section.signals}
                {connectPeers}
                now={circles.now}
                {selecting}
                {selectedIds}
                expanded={lists.isExpanded(section.key)}
                onExpandedChange={(expanded) => lists.setExpanded(section.key, expanded)}
                onToggleSelect={toggleSelect}
              />
            {/each}
            {#if discover.shown}
              <CirclesDiscoverSection
                list={discover}
                {connectPeers}
                now={circles.now}
                {selecting}
                {selectedIds}
                onToggleSelect={toggleSelect}
              />
            {/if}
          </div>
        {/snippet}
      </CirclesListMenu>
    {:else if circles.loading || discover.pending}
      <CirclesSkeleton />
    {:else if hasCircles}
      <p class="text-sm text-muted-foreground">{m.circles_all_no_results({ query })}</p>
    {:else}
      <p class="text-sm text-muted-foreground">
        {external ? m.circles_all_external_empty() : m.circles_all_empty()}
      </p>
    {/if}

    {#if selecting}
      <CirclesBulkBar signals={selected} onDone={finishSelecting} />
    {/if}
  </div>
</div>
