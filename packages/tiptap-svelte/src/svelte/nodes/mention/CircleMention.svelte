<script lang="ts">
  import type { MentionDataAdapter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { captureException } from "@sentry/svelte";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    CircleMentionCard,
    MentionCardSkeleton,
    MentionErrorCard,
    MentionMemoryFacts,
    useCircleCardExtras,
  } from "./cards";
  import { mentionStatusOf } from "./dataAdapter";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import { useMentionMemoryFacts } from "./memoryFacts.svelte";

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
  const circleCard = useCircleCardExtras();
  const circleQuery = adapter.useCircle(() => ({ id }));
  const circle = $derived(circleQuery.current);
  let detailsActive = $state(false);
  const memory = useMentionMemoryFacts(adapter, () =>
    detailsActive && circle?.href ? { kind: "circle", id } : undefined,
  );
  const displayLabel = $derived(getMentionDisplayLabel(circle?.name, label));
  const circleEmoji = $derived(circle?.emoji ?? emoji ?? "#");
  const href = $derived(circle?.href);
  const status = $derived(mentionStatusOf(circleQuery, (found) => found.href !== undefined));

  useNavigationPrefetch(() =>
    detailsActive && circle?.slug && href
      ? { kind: "circle", id, slug: circle.slug, href }
      : undefined,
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
  typeLabel={m.common_labels_circle()}
  accessibleLabel={displayLabel}
  {emoji}
  {contextLabel}
  {status}
  unavailableTitle={m.mentions_circle_unavailable_title()}
  class={className}
  {href}
  onActivate={activate}
  onDetailsActiveChange={(active) => (detailsActive = active)}
>
  {#snippet chip()}
    <span
      class="flex size-3.5 shrink-0 select-none items-center justify-center bg-transparent text-[0.9em] leading-none"
      >{circleEmoji}</span
    >
    <span class="truncate no-underline decoration-transparent">{displayLabel}</span>
  {/snippet}
  {#snippet details()}
    {#if status === "error"}
      <MentionErrorCard />
    {:else if circleCard && circle?.href && circle.slug}
      <circleCard.card slug={circle.slug} />
      <MentionMemoryFacts
        noun={memory.noun}
        facts={memory.facts}
        loading={memory.loading}
        error={memory.error}
        onShown={memory.report}
        class="px-3 pb-3 pt-2.5"
      />
    {:else if circle?.href}
      <CircleMentionCard
        name={circle.name ?? label}
        emoji={circle.emoji}
        description={circle.description}
        hasAccess={true}
        href={circle.href}
        memoryFacts={memory.facts}
        memoryFactsLoading={memory.loading}
        memoryFactsError={memory.error}
        memoryFactsNoun={memory.noun}
        memoryFactsShown={memory.report}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <CircleMentionCard name={displayLabel} emoji={null} hasAccess={false} />
    {/if}
  {/snippet}
</MentionShell>
