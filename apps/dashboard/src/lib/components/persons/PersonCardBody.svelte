<script lang="ts">
  import type { PersonCardHolds } from "./personCardHolds.svelte";
  import type { PersonCardContext } from "./types";
  import { Array } from "effect";
  import PersonCard from "./PersonCard.svelte";
  import PersonCardActions from "./PersonCardActions.svelte";
  import { usePersonCardData } from "./personCardData.svelte";

  interface Props {
    personId: string;
    context: PersonCardContext;
    framed: boolean;
    holds: PersonCardHolds;
    forgotten?: boolean;
  }

  let { personId, context, framed, holds, forgotten = $bindable(false) }: Props = $props();

  const data = usePersonCardData(() => personId);

  const waits = $derived(
    Array.dedupeWith([...data.waits, ...(context.waits ?? [])], (a, b) => a.id === b.id),
  );
</script>

<PersonCard
  phase={data.phase}
  person={data.person}
  merges={data.merges}
  promises={data.promises}
  {waits}
  encounters={context.encounters ?? data.encounters}
  now={Date.now()}
  {framed}
  {holds}
  onretry={data.retry}
>
  {#snippet actions(person)}
    <PersonCardActions {person} audience={context.audience ?? null} {holds} bind:forgotten />
  {/snippet}
</PersonCard>
