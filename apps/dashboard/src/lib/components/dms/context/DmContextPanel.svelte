<script module lang="ts">
  import { Duration } from "effect";

  const NOW_TICK = Duration.seconds(15);

  const TITLE_CLASS = "min-w-0 flex-1 truncate text-sm font-medium text-foreground";

  const SKELETON_SECTIONS = [
    ["w-4/5", "w-3/5"],
    ["w-2/3", "w-3/4", "w-1/2"],
    ["w-3/5", "w-2/5"],
  ];
</script>

<script lang="ts">
  import type { DmContextPlacement } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Drawer, Skeleton, SkeletonContext, useInterval } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { memberPresence } from "@reintersect/zero/helpers";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { upcomingWindow } from "$lib/components/calls/home/upcomingCalls";
  import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
  import { useZeroQuery } from "$lib/components/zero";
  import AgentChatsSection from "./AgentChatsSection.svelte";
  import { contextSections, contextStatus, isContextEmpty } from "./contextRows";
  import DecisionsSection from "./DecisionsSection.svelte";
  import DmProfileHeader from "./DmProfileHeader.svelte";
  import NextCallSection from "./NextCallSection.svelte";
  import PairMemorySection from "./PairMemorySection.svelte";
  import PromisesSection from "./PromisesSection.svelte";
  import SharedCirclesSection from "./SharedCirclesSection.svelte";
  import WaitingSection from "./WaitingSection.svelte";

  interface Props {
    partnerId: string;
    placement: DmContextPlacement;
    onclose: () => void;
    now?: number;
  }

  const { partnerId, placement, onclose, now }: Props = $props();

  const auth = useAuthContext();

  let tickedNow = $state(Date.now());

  useInterval(() => ({
    time: NOW_TICK,
    autoStart: true,
    execute: () => {
      tickedNow = Date.now();
    },
  }));

  const nowMs = $derived(now ?? tickedNow);
  const callFloor = $derived(upcomingWindow(nowMs).nowMs);
  const closedSince = $derived(reintersectClosedSince(nowMs));

  const audience = $derived({ kind: "direct" as const, memberIds: [auth.memberId, partnerId] });

  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const profileQuery = useZeroQuery(() => queries.memberProfile.byMember({ memberId: partnerId }));
  const callQuery = useZeroQuery(() => queries.dmContext.nextCall({ partnerId, nowMs: callFloor }));
  const promisesQuery = useZeroQuery(() => queries.dmExtras.pairPromises({ personId: partnerId }));
  const externalPromisesQuery = useZeroQuery(() =>
    queries.people.pairExternalPromises({ partnerId }),
  );
  const closedPromisesQuery = useZeroQuery(() =>
    queries.dmExtras.pairPromisesClosedByReintersect({
      personId: partnerId,
      sinceMs: closedSince,
    }),
  );
  const waitingQuery = useZeroQuery(() => queries.dmContext.waitingConversations({ partnerId }));
  const decisionsQuery = useZeroQuery(() => queries.dmContext.jointDecisions({ partnerId }));
  const agentChatsQuery = useZeroQuery(() => queries.dmContext.sharedAgentChats({ partnerId }));
  const circlesQuery = useZeroQuery(() => queries.dmContext.sharedCircles({ partnerId }));
  const memoriesQuery = useZeroQuery(() => queries.dmExtras.pairMemories({ personId: partnerId }));

  const listQueries = [
    promisesQuery,
    closedPromisesQuery,
    externalPromisesQuery,
    waitingQuery,
    decisionsQuery,
    agentChatsQuery,
    circlesQuery,
    memoriesQuery,
  ];

  const partner = $derived(personQuery.current);
  const partnerName = $derived(partner?.user?.firstName ?? "");
  const headerSettled = $derived(
    personQuery.notFound ||
      (partner !== undefined &&
        (profileQuery.current !== undefined ||
          profileQuery.complete ||
          profileQuery.error !== undefined)),
  );
  const title = $derived(
    partnerName ? m.dm_context_title({ name: partnerName }) : m.dm_context_title_unnamed(),
  );
  const sections = $derived(
    contextSections(
      {
        call: callQuery.current,
        promises: [...(promisesQuery.current ?? []), ...(closedPromisesQuery.current ?? [])],
        externalPromises: externalPromisesQuery.current ?? [],
        waiting: waitingQuery.current ?? [],
        decisions: decisionsQuery.current ?? [],
        agentChats: agentChatsQuery.current ?? [],
        circles: circlesQuery.current ?? [],
        memories: memoriesQuery.current ?? [],
      },
      { viewerId: auth.memberId, partnerId },
    ),
  );
  const listStatus = $derived(
    contextStatus([
      {
        complete: callQuery.complete,
        failed: callQuery.error !== undefined,
        hasRows: callQuery.current !== undefined,
      },
      ...listQueries.map((query) => ({
        complete: query.complete,
        failed: query.error !== undefined,
        hasRows: (query.current ?? []).length > 0,
      })),
    ]),
  );
  const status = $derived(listStatus === "ready" && !headerSettled ? "loading" : listStatus);
  const empty = $derived(isContextEmpty(sections));

  const retry = () => {
    callQuery.refetch();

    for (const query of listQueries) query.refetch();
  };
</script>

<section
  class="flex h-full min-h-0 w-full min-w-0 flex-col bg-background"
  aria-label={title}
  data-dm-context={partnerId}
  data-dm-context-state={status}
>
  <header
    class={cn(
      "flex h-12 shrink-0 items-center gap-1 border-b border-border/70",
      placement === "drawer" ? "px-2" : "pl-4 pr-12",
    )}
  >
    {#if placement === "drawer"}
      <Button
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.dm_context_close()}
        onclick={onclose}
      >
        <ChevronDown class="size-4" />
      </Button>
      <Drawer.Title class={TITLE_CLASS}>{title}</Drawer.Title>
    {:else}
      <h2 class={TITLE_CLASS}>{title}</h2>
    {/if}
  </header>

  <div
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-4"
    aria-busy={status === "loading"}
    data-vaul-no-drag
  >
    {#if status === "loading"}
      <SkeletonContext group="dm-context-skeleton" timeToShowMs={500}>
        <div class="flex flex-col gap-6" aria-hidden="true">
          {#each SKELETON_SECTIONS as rows, index (index)}
            <div class="flex flex-col gap-3">
              <Skeleton class="h-3 w-20" />
              {#each rows as width (width)}
                <Skeleton class={cn("h-4", width)} />
              {/each}
            </div>
          {/each}
        </div>
      </SkeletonContext>
    {:else if status === "error"}
      <p
        class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-muted-foreground"
        role="alert"
      >
        {m.dm_context_load_failed()}
        <button
          type="button"
          class="rounded-sm font-medium text-foreground/80 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={retry}
        >
          {m.common_actions_try_again()}
        </button>
      </p>
    {:else}
      <div class="flex flex-col gap-6">
        {#if partner}
          <DmProfileHeader
            {partnerId}
            person={{ ...partner, ...memberPresence(partner) }}
            profile={profileQuery.current ?? null}
          />
        {/if}
        {#if empty}
          <p class="text-[13px] leading-5 text-muted-foreground">
            {partnerName ? m.dm_context_empty({ name: partnerName }) : m.dm_context_empty_unnamed()}
          </p>
        {:else}
          {#if sections.call}
            <NextCallSection call={sections.call} {partnerName} {nowMs} />
          {/if}
          <PromisesSection
            promises={sections.promises}
            externalPromises={sections.externalPromises}
            {audience}
            {partnerName}
            {nowMs}
          />
          <WaitingSection waiting={sections.waiting} {partnerName} {nowMs} />
          <DecisionsSection decisions={sections.decisions} {nowMs} />
          <AgentChatsSection agentChats={sections.agentChats} {partnerName} {nowMs} />
          <SharedCirclesSection circles={sections.circles} />
          <PairMemorySection memories={sections.memories} {partnerName} />
        {/if}
      </div>
    {/if}
  </div>
</section>
