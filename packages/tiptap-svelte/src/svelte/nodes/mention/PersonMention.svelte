<script lang="ts">
  import type { MentionDataAdapter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { captureException } from "@sentry/svelte";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { isQuerySettled } from "#svelte/adapters/reactiveQuery.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PersonMentionCard,
  } from "./cards";
  import { mentionStatusOf } from "./dataAdapter";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import { useMentionMemoryFacts } from "./memoryFacts.svelte";
  import { useOptionalMentionAdapter } from "./searchContext";

  interface Props {
    data: MentionDataAdapter;
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const {
    data,
    id,
    label,
    serializedType,
    emoji,
    contextLabel,
    class: className,
  }: Props = $props();

  const adapter = untrack(() => data);
  const memoryFacts = useOptionalMentionAdapter()?.memoryFacts;
  const personQuery = adapter.usePerson(() => ({ id }));
  const person = $derived(personQuery.current);
  let detailsActive = $state(false);
  const sharedCirclesQuery = adapter.useSharedCircles?.(() =>
    detailsActive && person ? { id } : undefined,
  );
  const sharedCirclesSettled = $derived(
    sharedCirclesQuery !== undefined && isQuerySettled(sharedCirclesQuery),
  );
  const sharedCircles = $derived(sharedCirclesSettled ? (sharedCirclesQuery?.current ?? []) : []);
  const memory = useMentionMemoryFacts(adapter, () =>
    detailsActive && person ? { kind: "member", id } : undefined,
  );
  const displayLabel = $derived(getMentionDisplayLabel(person?.name, label));
  const isSelf = $derived(id === adapter.selfMemberId);
  const href = $derived(person?.href);
  const status = $derived(mentionStatusOf(personQuery));

  useNavigationPrefetch(() =>
    detailsActive && person && href ? { kind: "person", id, href } : undefined,
  );

  const activate = () => {
    if (!href) return;
    void goto(href).catch(captureException);
  };
</script>

<MentionShell
  {id}
  {label}
  {serializedType}
  typeLabel={m.mentions_type_person()}
  accessibleLabel={displayLabel}
  {emoji}
  {contextLabel}
  highlighted={isSelf}
  {status}
  unavailableTitle={m.mentions_person_unavailable_title()}
  class={className}
  {href}
  onActivate={activate}
  onDetailsActiveChange={(active) => (detailsActive = active)}
>
  {#snippet chip()}
    <span class="relative flex size-3.5 shrink-0 overflow-hidden rounded-full">
      <span class="absolute inset-0 flex items-center justify-center bg-muted"></span>
      <FacehashAvatar
        {id}
        name={displayLabel}
        imageUrl={person?.imageUrl}
        srcset={person?.imageSrcset}
        sizes="14px"
        loading={status === "loading"}
        class="relative size-full animate-in fade-in-0 duration-150 motion-reduce:animate-none"
      />
    </span>
    <span class="truncate no-underline decoration-transparent">{displayLabel}</span>
  {/snippet}
  {#snippet details()}
    {#if status === "error"}
      <MentionErrorCard />
    {:else if person}
      <PersonMentionCard
        {id}
        name={displayLabel}
        role={person.role}
        subtitle={person.subtitle}
        timeZone={memoryFacts?.enabled === true ? person.timeZone : null}
        imageUrl={person.imageUrl}
        imageSrcset={person.imageSrcset}
        {isSelf}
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
  {/snippet}
</MentionShell>
