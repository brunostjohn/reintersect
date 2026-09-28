<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ContinuityRow, DealtStarter } from "./engine";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";
  import { useOrgPermissions } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";
  import ContinuitySection from "./ContinuitySection.svelte";
  import { dealStarters, localDateKey, rankUnfinishedConversations, STARTER_POOL } from "./engine";
  import StarterSection from "./StarterSection.svelte";
  import { useStarterMemory } from "./useStarterMemory.svelte";
  import { useSuggestionSignals } from "./useSuggestionSignals.svelte";

  const STARTER_WAIT_MS = 1000;

  interface Props {
    core: ConversationCore;
  }

  const { core }: Props = $props();

  const auth = useAuthContext();
  const signals = useSuggestionSignals();
  const memory = useStarterMemory(() => auth.memberId);
  const providerGate = useModelProviderGate();
  const orgPermissions = useOrgPermissions();

  const mountedAt = Date.now();
  const today = localDateKey(mountedAt);

  untrack(() => {
    memory.prune(mountedAt);
    memory.rollDay(today);
  });

  let starterWaitExpired = $state(false);
  let deal = $state.raw<ReadonlyArray<DealtStarter> | null>(null);
  let impressedDealKey = $state<string | null>(null);
  let shown = $state(false);

  const startersReady = $derived(signals.startersSettled || starterWaitExpired);

  const ranked = $derived(
    rankUnfinishedConversations({
      rows: signals.continuityReady ? signals.candidates : [],
      favouriteIds: signals.favouriteIds,
      memory: memory.current,
      now: mountedAt,
    }),
  );
  const startersHidden = $derived(providerGate.blocked);
  const githubHint = $derived.by(() => {
    if (!(signals.codingEnabled && !signals.githubConnected)) return undefined;

    return orgPermissions.hasRole(["admin", "owner"]) ? "connect" : "ask";
  });
  const showStarters = $derived(!startersHidden && deal !== null);
  const dealKey = $derived(String(memory.current.shuffleCount));

  const dealEntities = () => {
    const shownPullRequests = new Set(
      ranked.rows.flatMap((row) => (row.pullRequest === null ? [] : [row.pullRequest.number])),
    );

    return {
      ...signals.entities,
      openPullRequests: signals.entities.openPullRequests.filter(
        (pullRequest) => !shownPullRequests.has(pullRequest.number),
      ),
    };
  };

  const dealFresh = () =>
    dealStarters({
      pool: STARTER_POOL,
      entities: dealEntities(),
      memory: memory.current,
      memberId: auth.memberId,
      today,
      now: Date.now(),
    });

  const dealNow = () => {
    const next = dealFresh();

    memory.recordDeal(
      next.map((starter) => starter.key),
      today,
    );
    deal = next;
  };

  $effect(() => {
    const timeout = setTimeout(() => {
      starterWaitExpired = true;
    }, STARTER_WAIT_MS);

    return () => clearTimeout(timeout);
  });

  $effect(() => {
    if (!startersReady || deal !== null) return;

    untrack(dealNow);
  });

  $effect(() => {
    if (!showStarters || deal === null) return;

    const keys = deal.map((starter) => starter.key);
    const key = `${dealKey}:${keys.join(",")}`;
    if (impressedDealKey === key) return;

    impressedDealKey = key;
    memory.recordImpressions({ keys, today, now: Date.now() });
  });

  $effect(() => {
    if (shown || !(showContinuity || showStarters || showProviderHint)) return;

    shown = true;
    analytics.capture("empty_state_shown", {
      kind: "agents_new_conversation",
      continuity_count: showContinuity ? ranked.rows.length : 0,
      starter_count: showStarters ? (deal?.length ?? 0) : 0,
    });
  });

  const shuffle = () => {
    memory.bumpShuffle();
    dealNow();
  };

  const pickStarter = (starter: DealtStarter) => {
    memory.recordClick(starter.key);
    analytics.capture("agent_suggestion_clicked", {
      source: "starter",
      position: starter.position,
      starter_key: starter.key,
      category: starter.category,
    });
    core.fillComposer(starter.text);
  };

  const dismissStarter = (starter: DealtStarter) => {
    memory.dismissStarter(starter.key, Date.now());
    analytics.capture("agent_suggestion_dismissed", {
      source: "starter",
      position: starter.position,
      starter_key: starter.key,
      category: starter.category,
    });

    const survivors = (deal ?? []).filter((candidate) => candidate.key !== starter.key);
    const survivorKeys = new Set(survivors.map((candidate) => candidate.key));
    const fresh = dealFresh().filter((candidate) => !survivorKeys.has(candidate.key));
    const survivorCategories = new Set(survivors.map((candidate) => candidate.category));
    const replacement =
      fresh.find((candidate) => !survivorCategories.has(candidate.category)) ?? fresh[0];
    const next =
      replacement === undefined
        ? survivors
        : Option.getOrElse(Array.insertAt(survivors, starter.position, replacement), () => [
            ...survivors,
            replacement,
          ]);
    const keys = next.map((candidate) => candidate.key);

    memory.recordDeal(keys, today);
    if (replacement !== undefined) {
      memory.recordImpressions({ keys: [replacement.key], today, now: Date.now() });
    }
    deal = next.map((candidate, position) => ({ ...candidate, position }));
  };

  const openRow = (row: ContinuityRow, position: number) => {
    analytics.capture("agent_suggestion_clicked", {
      source: "continuity",
      position,
      conversation_id: row.conversationId,
      reason: row.reason,
    });
  };

  const dismissRow = (row: ContinuityRow, position: number) => {
    memory.dismissConversation({
      conversationId: row.conversationId,
      lastMessageAt: row.lastMessageAt,
      now: Date.now(),
    });
    analytics.capture("agent_suggestion_dismissed", {
      source: "continuity",
      position,
      conversation_id: row.conversationId,
      reason: row.reason,
    });
  };

  const showContinuity = $derived(ranked.rows.length > 0);
  const showProviderHint = $derived(signals.continuityReady && startersHidden && !showContinuity);
</script>

<div class="flex flex-col gap-8" {...testIdProps("agentNewEmptyState")}>
  {#if showContinuity}
    <div class="motion-reduce:animate-none animate-message-reveal">
      <ContinuitySection
        rows={ranked.rows}
        conversationById={signals.conversationById}
        hasMore={ranked.hasMore}
        onOpen={openRow}
        onDismiss={dismissRow}
      />
    </div>
  {/if}

  {#if showStarters && deal !== null}
    <div
      class="motion-reduce:animate-none animate-message-reveal"
      style:animation-delay={showContinuity ? "80ms" : "0ms"}
    >
      <StarterSection
        starters={deal}
        {dealKey}
        alone={!showContinuity}
        {githubHint}
        onPick={pickStarter}
        onDismiss={dismissStarter}
        onShuffle={shuffle}
      />
    </div>
  {/if}

  {#if showProviderHint}
    <p
      class="px-1 text-[13px] text-muted-foreground motion-reduce:animate-none animate-message-reveal"
    >
      <button
        type="button"
        onclick={() => (providerConnection.open = true)}
        class="underline underline-offset-4 transition-colors hover:text-foreground"
      >
        {m.agents_new_conversation_provider_hint_link()}
      </button>
      {m.agents_new_conversation_provider_hint_suffix()}
    </p>
  {/if}
</div>
