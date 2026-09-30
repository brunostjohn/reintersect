<script lang="ts">
  import type { Snippet } from "svelte";
  import { LocalTime, MentionMemoryFacts } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { uniqueMemoryTexts } from "@reintersect/zero/helpers";
  import { analytics } from "$lib/analytics";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import PersonCardShell from "./PersonCardShell.svelte";
  import { personCardHasContent, personCardTimeZone } from "./peopleCard";

  interface Props {
    memberId: string;
    name: string;
    onopen?: () => void;
    children: Snippet;
  }

  const { memberId, name, onopen, children }: Props = $props();

  const memoryExtras = useMemoryExtrasFeature();
  const agentNoun = useAgentNoun();

  const viewerTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

  let detailsActive = $state(false);

  const querying = $derived(detailsActive && memoryExtras.current);
  const personQuery = useZeroQuery(
    () => (querying ? queries.people.person({ memberId }) : undefined),
    { ttl: "30s" },
  );
  const factsQuery = useZeroQuery(
    () => (querying ? queries.memories.entityFacts({ kind: "member", id: memberId }) : undefined),
    { ttl: "30s" },
  );
  const facts = $derived(uniqueMemoryTexts(factsQuery.current ?? []));
  const timeZone = $derived(
    personCardTimeZone({ timeZone: personQuery.current?.timeZone, viewerTimeZone }),
  );
  const hasContent = $derived(personCardHasContent({ factCount: facts.length, timeZone }));
  const resolved = $derived(
    querying &&
      (personQuery.complete || personQuery.error !== undefined) &&
      (factsQuery.complete || factsQuery.error !== undefined),
  );

  const reportMemoryFacts = (factCount: number) =>
    analytics.capture("mention_memory_facts_shown", {
      entity_kind: "member",
      fact_count: factCount,
    });
</script>

<PersonCardShell
  {name}
  {hasContent}
  {resolved}
  onactive={(active) => (detailsActive = active)}
  {onopen}
>
  {@render children()}

  {#snippet details()}
    <div class="flex flex-col gap-2 p-3">
      <div class="flex min-w-0 items-baseline justify-between gap-3">
        <p class="min-w-0 truncate text-[13px] font-medium text-foreground">{name}</p>
        <LocalTime {timeZone} class="shrink-0 text-xs text-muted-foreground/80" />
      </div>

      <MentionMemoryFacts
        noun={agentNoun.lowerPlural}
        {facts}
        onShown={reportMemoryFacts}
        class="pt-2"
      />
    </div>
  {/snippet}
</PersonCardShell>
