<script module lang="ts">
  import type { RepositoryMemoryCard } from "./repositoryMemoryCardQuery";
  import { m } from "@reintersect/copy/messages";

  type RepositoryMemoryFact = RepositoryMemoryCard["facts"][number];

  const FACT_LIMIT = 3;
  const ROW =
    "flex items-start gap-x-3 py-1.5 text-left transition-colors max-sm:flex-wrap max-sm:gap-y-0.5";
  const KIND_WORDS: Record<RepositoryMemoryFact["kind"], string> = {
    commitment: m.agents_activity_repository_memory_kind_commitment(),
    decision: m.agents_activity_repository_memory_kind_decision(),
    knowledge: m.agents_activity_repository_memory_kind_knowledge(),
    personal: m.agents_activity_repository_memory_kind_personal(),
    preference: m.agents_activity_repository_memory_kind_preference(),
    profile: m.agents_activity_repository_memory_kind_profile(),
    work_state: m.agents_activity_repository_memory_kind_work_state(),
  };

  const capturedRepositories = new Set<string>();
</script>

<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Brain from "@lucide/svelte/icons/brain";
  import { analytics } from "$lib/analytics";
  import { relativeDayLabel } from "./relativeDayLabel";

  interface Props {
    repositoryId: string;
    fullName: string;
    card: RepositoryMemoryCard | null;
    ready: boolean;
  }

  const { repositoryId, fullName, card, ready }: Props = $props();

  const remembered = $derived(card?.enabled === true);
  const narrative = $derived(remembered ? card?.narrative : null);
  const facts = $derived(remembered ? (card?.facts ?? []).slice(0, FACT_LIMIT) : []);
  const lastChange = $derived(remembered ? card?.lastChange : null);
  const populated = $derived(
    ready && (Boolean(narrative) || facts.length > 0 || Boolean(lastChange)),
  );

  $effect(() => {
    if (!populated || capturedRepositories.has(repositoryId)) return;

    capturedRepositories.add(repositoryId);
    analytics.capture("repository_card_shown", {
      repository_id: repositoryId,
      fact_count: facts.length,
      has_narrative: Boolean(narrative),
    });
  });
</script>

{#snippet factBody(fact: RepositoryMemoryFact, linked: boolean)}
  <span class="w-[68px] shrink-0 text-[11px] leading-5 text-muted-foreground">
    {KIND_WORDS[fact.kind]}
  </span>
  <span
    class="line-clamp-2 min-w-0 flex-1 text-[13px] leading-5 max-sm:order-last max-sm:basis-full"
  >
    {fact.text}
  </span>
  <span class="shrink-0 text-[11px] leading-5 tabular-nums text-muted-foreground max-sm:ml-auto">
    {relativeDayLabel(fact.recordedOn)}
  </span>
  {#if linked}
    <ArrowUpRight
      class="mt-0.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/fact:opacity-100 group-focus-visible/fact:opacity-100"
      aria-hidden="true"
    />
  {:else}
    <span class="size-3.5 shrink-0" aria-hidden="true"></span>
  {/if}
{/snippet}

{#if populated}
  <section
    aria-label={m.agents_activity_repository_memory_label()}
    class="rounded-md border border-border/70 bg-muted/20 p-3"
    data-repository-memory
  >
    <h3 class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <Brain class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="font-medium">{m.common_labels_from_memory()}</span>
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate font-mono">{fullName}</span>
    </h3>

    {#if narrative}
      <p class="mt-4 line-clamp-3 text-[13px] leading-snug text-foreground">{narrative}</p>
    {/if}

    {#if facts.length > 0}
      <ul class="mt-3.5 divide-y divide-border/60">
        {#each facts as fact (fact.memoryId)}
          <li class="min-w-0">
            {#if fact.permalink}
              <a
                href={fact.permalink}
                class="{ROW} group/fact -mx-2 rounded-md px-2 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                {@render factBody(fact, true)}
              </a>
            {:else}
              <div class={ROW}>{@render factBody(fact, false)}</div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if lastChange}
      <p class="mt-3.5 truncate text-[11px] text-muted-foreground">
        {m.agents_activity_repository_memory_last_change()}
        {#if lastChange.permalink}
          <a
            href={lastChange.permalink}
            class="underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
          >
            {lastChange.text}
          </a>
        {:else}
          {lastChange.text}
        {/if}
      </p>
    {/if}
  </section>
{/if}
