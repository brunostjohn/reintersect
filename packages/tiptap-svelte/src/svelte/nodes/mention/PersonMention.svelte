<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { FacehashAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { base } from "$app/paths";
  import MentionCardSkeleton from "./cards/MentionCardSkeleton.svelte";
  import MentionErrorCard from "./cards/MentionErrorCard.svelte";
  import PersonMentionCard from "./cards/PersonMentionCard.svelte";
  import { getMentionDisplayLabel } from "./displayLabel";
  import MentionShell from "./MentionShell.svelte";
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
  const { imageResolver } = useMentionAdapter();
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: id }));
  const person = $derived(personQuery.current);
  const displayLabel = $derived(getMentionDisplayLabel(person?.user?.name, label));
  const imageUrl = $derived(imageResolver(person?.user?.image));
  const isSelf = $derived(id === z.context?.memberId);
  const status = $derived.by<MentionStatus>(() => {
    if (personQuery.error) return "error";
    if (personQuery.notFound) return "unavailable";
    if (person) return "available";
    return "loading";
  });

  const activate = () => {
    if (!person) return;
    void goto(`${base}/people/${id}`).catch(captureException);
  };
</script>

<MentionShell
  {id}
  {label}
  {serializedType}
  typeLabel="Person"
  accessibleLabel={displayLabel}
  {emoji}
  {contextLabel}
  highlighted={isSelf}
  {status}
  unavailableTitle="This person isn’t available to you"
  class={className}
  onActivate={activate}
>
  {#snippet chip()}
    <span class="relative flex size-3.5 shrink-0 overflow-hidden rounded-full">
      <span class="absolute inset-0 flex items-center justify-center bg-muted"></span>
      <FacehashAvatar
        {id}
        name={displayLabel}
        {imageUrl}
        loading={status === "loading"}
        class="relative size-full"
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
        subtitle={person.subtitle}
        {imageUrl}
        {isSelf}
        onActivate={activate}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <div class="space-y-1">
        <p class="text-sm font-semibold">Person unavailable</p>
        <p class="text-muted-foreground text-xs leading-relaxed">
          This person may have left the workspace.
        </p>
      </div>
    {/if}
  {/snippet}
</MentionShell>
