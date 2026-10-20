<script lang="ts">
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Sidebar } from "@reintersect/ui";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { Array, Option } from "effect";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { usePersonPins } from "$lib/components/peopleAll/personPins.svelte";
  import {
    hasHiddenNews,
    isPinned,
    PIN_ORDER,
    sidebarPeople,
  } from "$lib/components/peopleAll/personRanking";
  import { usePersonSignals } from "$lib/components/peopleAll/personSignals.svelte";
  import SidebarSection from "$lib/components/ui/sidebar/SidebarSection.svelte";
  import SidebarSeeMoreRow from "$lib/components/ui/sidebar/SidebarSeeMoreRow.svelte";
  import { SidebarCarry } from "$lib/components/ui/sidebar/sidebarCarry.svelte";
  import {
    SidebarRanking,
    useSidebarRankingPaused,
  } from "$lib/components/ui/sidebar/sidebarRanking.svelte";
  import { PinnedRowDnd } from "$lib/dnd/pinnedRowDnd.svelte";
  import { useOrgPermissions } from "$lib/hooks";
  import PeopleAllPrefetch from "$lib/prefetches/PeopleAllPrefetch.svelte";
  import { preloadRouteCode } from "$lib/prefetches/routeCode";
  import SettingsPrefetch from "$lib/prefetches/SettingsPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import PeopleEmptyState from "./PeopleEmptyState.svelte";
  import PeopleError from "./PeopleError.svelte";
  import PeopleSkeleton from "./PeopleSkeleton.svelte";
  import PersonItem from "./PersonItem.svelte";
  import PinnedPeople from "./PinnedPeople.svelte";

  const people = usePersonSignals({ fill: true });
  const orgPermissions = useOrgPermissions();

  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const signalsById = $derived(new Map(people.signals.map((signal) => [signal.personId, signal])));
  const pinned = $derived(Array.sort(Array.filter(people.signals, isPinned), PIN_ORDER));
  const pinnedDnd = new PinnedRowDnd({
    rows: () =>
      pinned.map((signal) => ({
        id: signal.personId,
        position: signal.pinPosition ?? "",
        signal,
      })),
    pins: usePersonPins(),
    handle: "[data-pinned-person]",
  });
  const ranked = $derived(
    sidebarPeople({
      signals: people.signals,
      now: people.now,
      currentPersonId: undefined,
    }),
  );
  const ranking = new SidebarRanking({
    rows: () => ranked.active,
    paused: useSidebarRankingPaused(),
  });
  const carried = new SidebarCarry({
    rows: () =>
      Array.filterMap(ranking.rows, ({ personId }) =>
        Option.filter(
          Option.fromNullable(signalsById.get(personId)),
          (signal) => !isPinned(signal),
        ),
      ),
    pool: () => people.signals.filter((signal) => !isPinned(signal)),
    currentId: () => people.currentPersonId,
    key: (signal) => signal.personId,
  });
  const active = $derived(carried.rows);
  const shownPersonIds = $derived(new Set([...pinned, ...active].map(({ personId }) => personId)));
  const hasMorePeople = $derived(
    people.signals.some(({ personId }) => !shownPersonIds.has(personId)),
  );
  const hiddenNews = $derived(
    hasHiddenNews({
      signals: people.signals,
      shownIds: active.map(({ personId }) => personId),
    }),
  );
  const allPeopleHref = resolve("/people/all");
  const inviteIntent = usePrefetchIntent(() =>
    preloadRouteCode({
      route: "/settings/workspace/members",
      href: resolve("/settings/workspace/members"),
    }),
  );

  const invite = () =>
    goto(resolve("/settings/workspace/invites?invite=true"), {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });
</script>

{#if inviteIntent.active}
  <SettingsPrefetch href="/settings/workspace/invites" />
{/if}

<SidebarSection
  sectionKey="people"
  label={m.common_labels_people()}
  loading={people.incompleteWithData}
  loadingLabel={m.sidebar_people_loading()}
  testId="peopleSidebar"
>
  {#snippet actions()}
    {#if isAdmin}
      <Sidebar.GroupAction
        class="static size-7 shrink-0 text-muted-foreground transition-colors hover:bg-sidebar-foreground/15 hover:text-sidebar-foreground focus-visible:bg-sidebar-foreground/15 focus-visible:text-sidebar-foreground"
        aria-label={m.sidebar_people_invite_new_person()}
        title={m.sidebar_people_invite_new_person()}
        onclick={() => void invite()}
        {@attach inviteIntent.attach}
      >
        <Plus />
      </Sidebar.GroupAction>
    {/if}
  {/snippet}
  <Sidebar.Menu {@attach pinnedDnd.gaps}>
    {#if people.error}
      <PeopleError onRetry={() => people.refetch()} />
    {:else if people.signals.length > 0}
      <PinnedPeople dnd={pinnedDnd} />
      {#each active as { person } (person.id)}
        <PersonItem
          id={person.id}
          user={person.user}
          conversation={person.fromConversations[0]}
          timeZone={person.timeZone}
          status={memberPresence(person)}
        />
      {/each}
      {#if hasMorePeople}
        <SidebarSeeMoreRow
          href={allPeopleHref}
          label={m.sidebar_people_see_more()}
          active={page.url.pathname === allPeopleHref}
          newsLabel={hiddenNews ? m.people_sidebar_hidden_activity() : undefined}
          testId="allPeopleRow"
        >
          {#snippet prefetch()}
            <PeopleAllPrefetch />
          {/snippet}
        </SidebarSeeMoreRow>
      {/if}
    {:else if people.notFound || !people.loading}
      <PeopleEmptyState {isAdmin} />
    {:else}
      <PeopleSkeleton />
    {/if}
  </Sidebar.Menu>
</SidebarSection>
