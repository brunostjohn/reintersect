<script lang="ts">
  import type { NamedPeopleSignal } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { Array, Schema } from "effect";
  import { useSearchParams } from "runed/kit";
  import { SvelteMap } from "svelte/reactivity";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useMemoryExtrasFeature, useOrgPermissions } from "$lib/hooks";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import { testIdProps } from "$lib/utils";
  import EveryoneSection from "./EveryoneSection.svelte";
  import PeopleAllHeader from "./PeopleAllHeader.svelte";
  import PeopleBulkBar from "./PeopleBulkBar.svelte";
  import PeopleListMenu from "./PeopleListMenu.svelte";
  import PeopleSection from "./PeopleSection.svelte";
  import { searchPeople } from "./peopleAllRows";
  import { peopleAllSections } from "./personRanking";
  import { usePersonSignals } from "./personSignals.svelte";

  const PEOPLE_ALL_PARAMS = Schema.standardSchemaV1(
    Schema.mutable(Schema.Struct({ q: Schema.optionalWith(Schema.String, { default: () => "" }) })),
  );
  const QUIET_LIST_KEY = "people-quiet";
  const SKELETON_NAME_WIDTHS = ["w-28", "w-40", "w-32", "w-24", "w-36", "w-28"] as const;

  const people = usePersonSignals({ fill: false });
  const params = useSearchParams(PEOPLE_ALL_PARAMS, { pushHistory: false, noScroll: true });
  const lists = useCircleLists();
  const orgPermissions = useOrgPermissions();
  const memoryExtras = useMemoryExtrasFeature();

  let selecting = $state(false);
  const selection = new SvelteMap<string, NamedPeopleSignal>();

  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const sections = $derived(
    peopleAllSections({ signals: searchPeople(people.signals, params.q), now: people.now }),
  );
  const selected = $derived(Array.fromIterable(selection.values()));
  const hasPeople = $derived(people.signals.length > 0);

  const invite = () =>
    goto(resolve("/settings/workspace/invites?invite=true"), {
      state: { settingsReturnMeToUrl: page.url.pathname },
    });

  const toggleSelect = (signal: NamedPeopleSignal) => {
    if (selection.has(signal.personId)) selection.delete(signal.personId);
    else selection.set(signal.personId, signal);
  };

  const finishSelecting = () => {
    selecting = false;
    selection.clear();
  };

  const toggleSelecting = () => {
    if (selecting) finishSelecting();
    else selecting = true;
  };
</script>

<div class={cn("p-4 sm:p-6 lg:p-8 xl:p-16", selecting && "max-md:pb-24")}>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 lg:gap-8">
    <PeopleAllHeader
      query={params.q}
      {selecting}
      showSelect={hasPeople}
      showInvite={isAdmin}
      onQueryChange={(query) => (params.q = query)}
      onToggleSelecting={toggleSelecting}
      onInvite={() => void invite()}
    />

    {#if people.error}
      <div class="flex flex-col items-start gap-3 text-sm text-muted-foreground" role="alert">
        <p class="flex items-center gap-2">
          <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          {m.people_all_load_failed()}
        </p>
        <Button variant="secondary" onclick={() => people.refetch()}>
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if hasPeople}
      <PeopleListMenu>
        {#snippet children(menuProps)}
          <div {...menuProps} class="flex flex-col gap-6">
            {#each sections as section (section.key)}
              <PeopleSection
                sectionKey={section.key}
                signals={section.signals}
                now={people.now}
                localTimes={memoryExtras.current}
                {selecting}
                selected={selection}
                expanded={lists.isExpanded(QUIET_LIST_KEY)}
                onExpandedChange={(expanded) => lists.setExpanded(QUIET_LIST_KEY, expanded)}
                onToggleSelect={toggleSelect}
              />
            {/each}
            <EveryoneSection
              {people}
              search={params.q}
              localTimes={memoryExtras.current}
              {selecting}
              selected={selection}
              onToggleSelect={toggleSelect}
            >
              {#snippet emptyState()}
                {#if sections.length === 0}
                  <p class="text-sm text-muted-foreground">
                    {m.people_all_no_results({ query: params.q })}
                  </p>
                {/if}
              {/snippet}
            </EveryoneSection>
          </div>
        {/snippet}
      </PeopleListMenu>
    {:else if people.loading}
      <SkeletonContext group="people-all-skeleton" timeToShowMs={300}>
        <ul class="flex flex-col" aria-hidden="true">
          {#each SKELETON_NAME_WIDTHS as width, row (row)}
            <li class="flex h-10 items-center gap-3">
              <Skeleton class="size-5 shrink-0 rounded-full" />
              <Skeleton class="h-4 {width}" />
            </li>
          {/each}
        </ul>
      </SkeletonContext>
    {:else}
      <p
        class="flex items-center gap-2 text-sm text-muted-foreground"
        {...testIdProps("peopleAllEmpty")}
      >
        <Sticker class="size-4 shrink-0" aria-hidden="true" />
        {isAdmin ? m.people_all_empty_admin() : m.people_all_empty_member()}
      </p>
    {/if}

    {#if selecting}
      <PeopleBulkBar signals={selected} onDone={finishSelecting} />
    {/if}
  </div>
</div>
