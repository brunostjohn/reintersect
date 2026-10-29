<script lang="ts">
  import type { MentionDataAdapter } from "#svelte/nodes/mention/types.ts";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { isQuerySettled } from "#svelte/adapters/reactiveQuery.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PersonMentionCard,
  } from "#svelte/nodes/mention/cards/index.ts";
  import { mentionStatusOf } from "#svelte/nodes/mention/dataAdapter.ts";
  import { getMentionDisplayLabel } from "#svelte/nodes/mention/displayLabel.ts";
  import { useMentionMemoryFacts } from "#svelte/nodes/mention/memoryFacts.svelte.ts";
  import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";

  interface Props {
    data: MentionDataAdapter;
    memberId: string;
    name: string;
  }

  const { data, memberId, name }: Props = $props();

  const adapter = untrack(() => data);
  const memoryFacts = useOptionalMentionAdapter()?.memoryFacts;
  const personQuery = adapter.usePerson(() => ({ id: memberId }));
  const person = $derived(personQuery.current);
  const sharedCirclesQuery = adapter.useSharedCircles?.(() =>
    person ? { id: memberId } : undefined,
  );
  const sharedCirclesSettled = $derived(
    sharedCirclesQuery !== undefined && isQuerySettled(sharedCirclesQuery),
  );
  const sharedCircles = $derived(sharedCirclesSettled ? (sharedCirclesQuery?.current ?? []) : []);
  const memory = useMentionMemoryFacts(adapter, () =>
    person ? { kind: "member", id: memberId } : undefined,
  );

  const status = $derived(mentionStatusOf(personQuery));
  const displayLabel = $derived(getMentionDisplayLabel(person?.name, name));
  const href = $derived(person?.href);

  useNavigationPrefetch(() => (href ? { kind: "person", id: memberId, href } : undefined));
</script>

{#if status === "error"}
  <MentionErrorCard />
{:else if person}
  <PersonMentionCard
    id={memberId}
    name={displayLabel}
    role={person.role}
    subtitle={person.subtitle}
    timeZone={memoryFacts?.enabled === true ? person.timeZone : null}
    imageUrl={person.imageUrl}
    imageSrcset={person.imageSrcset}
    isSelf={memberId === adapter.selfMemberId}
    {sharedCircles}
    sharedCirclesLoading={sharedCirclesQuery !== undefined && !sharedCirclesSettled}
    sharedCirclesError={sharedCirclesQuery?.status === "error"}
    {href}
    memoryFacts={memory.facts}
    memoryFactsLoading={memory.loading}
    memoryFactsError={memory.error}
    memoryFactsNoun={memory.noun}
    memoryFactsShown={memory.report}
  />
{:else if status === "loading"}
  <MentionCardSkeleton />
{:else}
  <MentionUnavailableCard label={m.circles_reference_person_unavailable()} />
{/if}
