<script lang="ts">
  import type { PersonCardAudience, PersonPromiseView } from "./types";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import ExternalPromiseRow from "./ExternalPromiseRow.svelte";
  import PersonCardTrigger from "./PersonCardTrigger.svelte";

  interface Props {
    promise: PersonPromiseView;
    now: number;
    audience?: PersonCardAudience;
    class?: string;
  }

  const { promise, now, audience = null, class: className }: Props = $props();

  const context = $derived({ audience });
</script>

<ExternalPromiseRow {promise} {now} class={className}>
  {#snippet lead()}
    <ExternalPersonAvatar
      id={promise.personId}
      name={promise.ownerName}
      sizes="16px"
      class="size-4"
    />
  {/snippet}
  {#snippet owner()}
    <PersonCardTrigger
      personId={promise.personId}
      name={promise.ownerName}
      {context}
      class="text-foreground/80"
    >
      {promise.ownerName}
    </PersonCardTrigger>
    <span class="text-muted-foreground">{m.people_external_mark()}</span>
  {/snippet}
</ExternalPromiseRow>
