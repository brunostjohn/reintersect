<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { m } from "@reintersect/copy/messages";
  import { circlePath } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { CircleMentionCard, MentionCardSkeleton, MentionErrorCard } from "./cards";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
  import { useMentionMemoryFacts } from "./memoryFacts.svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, label, serializedType, emoji, contextLabel, class: className }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.byId({ circleId: id }));
  const circle = $derived(circleQuery.current);
  let detailsActive = $state(false);
  const memory = useMentionMemoryFacts(() =>
    detailsActive && circle?.slug ? { kind: "circle", id } : undefined,
  );
  const displayLabel = $derived(getMentionDisplayLabel(circle?.name, label));
  const circleEmoji = $derived(circle?.emoji ?? emoji ?? "#");
  const href = $derived(circle?.slug ? circlePath({ teamSlug: circle.slug }) : undefined);
  const status = $derived.by<MentionStatus>(() => {
    if (circleQuery.error) return "error";
    if (circleQuery.notFound) return "unavailable";
    if (circle?.slug) return "available";
    return "loading";
  });

  useNavigationPrefetch(() =>
    detailsActive && circle && href ? { kind: "circle", id, slug: circle.slug, href } : undefined,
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
    {:else if circle?.slug}
      <CircleMentionCard
        name={circle.name ?? label}
        emoji={circle.emoji}
        description={circle.description}
        hasAccess={true}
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
      <CircleMentionCard name={displayLabel} emoji={null} hasAccess={false} />
    {/if}
  {/snippet}
</MentionShell>
