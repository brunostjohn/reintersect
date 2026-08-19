<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import CircleMentionCard from "./cards/CircleMentionCard.svelte";
  import MentionCardSkeleton from "./cards/MentionCardSkeleton.svelte";
  import MentionErrorCard from "./cards/MentionErrorCard.svelte";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";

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
  const displayLabel = $derived(getMentionDisplayLabel(circle?.name, label));
  const circleEmoji = $derived(circle?.emoji ?? emoji ?? "#");
  const status = $derived.by<MentionStatus>(() => {
    if (circleQuery.error) return "error";
    if (circleQuery.notFound) return "unavailable";
    if (circle?.slug) return "available";
    return "loading";
  });

  const activate = () => {
    if (!circle?.slug) return;
    void goto(`${base}/circles/${circle.slug}`).catch(captureException);
  };
</script>

<MentionShell
  {id}
  {label}
  {serializedType}
  typeLabel="Circle"
  accessibleLabel={displayLabel}
  {emoji}
  {contextLabel}
  {status}
  unavailableTitle="This circle isn’t available to you"
  class={className}
  onActivate={activate}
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
        visibility={circle.visibility}
        onActivate={activate}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <div class="space-y-1">
        <p class="text-sm font-semibold">Circle unavailable</p>
        <p class="text-muted-foreground text-xs leading-relaxed">
          This circle may have been deleted or isn’t available to you.
        </p>
      </div>
    {/if}
  {/snippet}
</MentionShell>
