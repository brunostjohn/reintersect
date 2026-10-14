<script module lang="ts">
  const PERSON_ROW_PX = 40;

  const PERSON_TWO_LINE_ROW_PX = 56;

  const SKELETON_NAME_WIDTHS = ["w-28", "w-40", "w-32", "w-24", "w-36", "w-28"] as const;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonSignalsState } from "./personSignals.svelte";
  import type { EveryoneMember, NamedPeopleSignal } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, SkeletonContext, useIsPhone } from "@reintersect/ui";
  import { PEOPLE_EVERYONE_PAGE_SIZE } from "@reintersect/zero";
  import { ZeroVirtualList } from "$lib/components/zero";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { testIdProps } from "$lib/utils";
  import { useEveryoneList } from "./everyoneList.svelte";
  import PersonListRow from "./PersonListRow.svelte";
  import { rowLine } from "./peopleAllRows";

  interface Props {
    people: PersonSignalsState;
    search: string;
    localTimes: boolean;
    selecting: boolean;
    selected: ReadonlyMap<string, NamedPeopleSignal>;
    onToggleSelect: (signal: NamedPeopleSignal) => void;
    emptyState: Snippet;
  }

  const { people, search, localTimes, selecting, selected, onToggleSelect, emptyState }: Props =
    $props();

  const HEADING_ID = "people-section-everyone";

  const appShell = useAppShellContext();
  const phone = useIsPhone();
  const list = useEveryoneList(() => search);

  const showHeading = $derived(list.hasRows || !(list.searching || list.empty));

  const lineOf = (signal: NamedPeopleSignal) =>
    rowLine({ signal, section: "everyone", now: people.now });

  const estimateRowSize = (member: EveryoneMember) => {
    const signal = people.signalOf(member);

    return phone.current && signal !== undefined && lineOf(signal).kind !== "none"
      ? PERSON_TWO_LINE_ROW_PX
      : PERSON_ROW_PX;
  };
</script>

{#snippet skeletonRows()}
  <SkeletonContext group="people-everyone-skeleton" timeToShowMs={0}>
    <ul class="flex flex-col" aria-hidden="true">
      {#each SKELETON_NAME_WIDTHS as width, row (row)}
        <li class="flex h-10 items-center gap-3">
          <Skeleton class="size-5 shrink-0 rounded-full" />
          <Skeleton class="h-4 {width}" />
        </li>
      {/each}
    </ul>
  </SkeletonContext>
{/snippet}

<section
  aria-labelledby={showHeading ? HEADING_ID : undefined}
  class="flex flex-col gap-1"
  {...testIdProps("peopleSection-everyone")}
>
  {#if showHeading}
    <div class="flex h-8 items-center gap-2">
      <h2 id={HEADING_ID} class="text-xs font-semibold uppercase text-muted-foreground">
        {m.people_all_section_everyone()}
      </h2>
      {#if list.count}
        <span class="text-xs tabular-nums text-muted-foreground">{list.count}</span>
      {/if}
    </div>
  {/if}
  <ZeroVirtualList
    getScrollElement={() => appShell.mainContent}
    listDir="forward"
    listContextParams={list.listContextParams}
    getPageQuery={list.getPageQuery}
    getSingleQuery={list.getSingleQuery}
    toStartRow={list.toStartRow}
    getRowKey={list.getRowKey}
    pageSize={PEOPLE_EVERYONE_PAGE_SIZE}
    itemSize={PERSON_ROW_PX}
    {estimateRowSize}
  >
    {#snippet children(member)}
      {@const signal = people.signalOf(member)}
      {#if signal}
        <PersonListRow
          section="everyone"
          {signal}
          line={lineOf(signal)}
          now={people.now}
          {localTimes}
          {selecting}
          selected={selected.has(signal.personId)}
          {onToggleSelect}
        />
      {:else}
        <div class="flex h-10 items-center gap-3" aria-hidden="true">
          <Skeleton class="size-5 shrink-0 rounded-full" />
          <Skeleton class="h-4 w-32" />
        </div>
      {/if}
    {/snippet}

    {#snippet listSkeleton()}
      {#if !list.searching}
        {@render skeletonRows()}
      {/if}
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet error()}
      <div class="flex flex-col items-start gap-3 text-sm text-muted-foreground" role="alert">
        <p class="flex items-center gap-2">
          <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          {m.people_all_load_failed()}
        </p>
        <Button variant="secondary" onclick={list.retry}>{m.common_actions_try_again()}</Button>
      </div>
    {/snippet}

    {#snippet empty()}
      {@render emptyState()}
    {/snippet}
  </ZeroVirtualList>
</section>
