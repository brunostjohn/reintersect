<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { m } from "@reintersect/copy/messages";
  import { personPath } from "@reintersect/effect/schema";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
    PersonMentionCard,
  } from "./cards";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import { useMentionMemoryFacts } from "./memoryFacts.svelte";
  import { useMentionAdapter } from "./searchContext";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, label, serializedType, emoji, contextLabel, class: className }: Props = $props();

  const z = useZero();
  const { imageResolver, imageSrcsetResolver, memoryFacts } = useMentionAdapter();
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: id }));
  const person = $derived(personQuery.current);
  let detailsActive = $state(false);
  const sharedCirclesQuery = useZeroQuery(
    () => (detailsActive && person ? queries.people.sharedCircles({ memberId: id }) : undefined),
    { ttl: "30s" },
  );
  const sharedCircles = $derived(
    (sharedCirclesQuery.complete ? (sharedCirclesQuery.current ?? []) : []).map((team) => ({
      emoji: team.emoji,
      name: team.name,
      slug: team.slug,
    })),
  );
  const memory = useMentionMemoryFacts(() =>
    detailsActive && person ? { kind: "member", id } : undefined,
  );
  const displayLabel = $derived(getMentionDisplayLabel(person?.user?.name, label));
  const imageUrl = $derived(imageResolver(person?.user?.image));
  const imageSrcset = $derived(person?.user ? imageSrcsetResolver?.(person.user) : undefined);
  const isSelf = $derived(id === z.context?.memberId);
  const href = $derived(person ? personPath({ personId: id }) : undefined);
  const status = $derived.by<MentionStatus>(() => {
    if (personQuery.error) return "error";
    if (personQuery.notFound) return "unavailable";
    if (person) return "available";
    return "loading";
  });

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
        {imageUrl}
        srcset={imageSrcset}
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
        {imageUrl}
        {imageSrcset}
        {isSelf}
        {sharedCircles}
        sharedCirclesLoading={!(sharedCirclesQuery.complete || sharedCirclesQuery.error)}
        sharedCirclesError={Boolean(sharedCirclesQuery.error)}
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
