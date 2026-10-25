<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonCardHolds } from "./personCardHolds.svelte";
  import type {
    PersonCardPerson,
    PersonCardPhase,
    PersonEncounter,
    PersonMergeView,
    PersonPromiseView,
    PersonWaitView,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { MEMBER_CARD_FRAME_CLASS } from "$lib/components/identity/memberCard";
  import PersonCardHeader from "./PersonCardHeader.svelte";
  import PersonMergeSuggestions from "./PersonMergeSuggestions.svelte";
  import PersonMetIn from "./PersonMetIn.svelte";
  import PersonOpenItems from "./PersonOpenItems.svelte";

  interface Props {
    phase: PersonCardPhase;
    person: PersonCardPerson | undefined;
    merges?: ReadonlyArray<PersonMergeView>;
    waits?: ReadonlyArray<PersonWaitView>;
    promises?: ReadonlyArray<PersonPromiseView>;
    encounters?: ReadonlyArray<PersonEncounter> | null;
    now: number;
    peek?: boolean;
    framed?: boolean;
    holds?: PersonCardHolds;
    actions?: Snippet<[PersonCardPerson]>;
    onretry: () => void;
  }

  const {
    phase,
    person,
    merges = [],
    waits = [],
    promises = [],
    encounters = null,
    now,
    peek = false,
    framed = true,
    holds,
    actions,
    onretry,
  }: Props = $props();

  const personWaits = $derived(
    person === undefined ? [] : waits.filter(({ personId }) => personId === person.personId),
  );
</script>

<div
  class={framed ? MEMBER_CARD_FRAME_CLASS : undefined}
  data-person-card={person?.personId ?? ""}
  data-person-card-phase={phase}
>
  <div
    class={cn(
      "flex flex-col overscroll-contain",
      framed && "max-h-[min(34rem,80dvh)] overflow-y-auto",
    )}
  >
    {#if phase === "ready" && person !== undefined}
      <div class="flex flex-col gap-2 p-3">
        <PersonCardHeader {person} {peek} {holds} />
        {#if !peek && merges.length > 0}
          <PersonMergeSuggestions personId={person.personId} {merges} />
        {/if}
      </div>

      {#if personWaits.length + promises.length > 0}
        <PersonOpenItems waits={personWaits} {promises} {now} {peek} />
      {/if}

      {#if encounters !== null && encounters.length > 0}
        <PersonMetIn name={person.name} {encounters} {holds} />
      {/if}

      {#if !peek}
        {@render actions?.(person)}
      {/if}
    {:else if phase === "failed" && peek}
      <p class="p-3 text-[13px] leading-5 text-muted-foreground" role="status">
        {m.people_card_peek_load_failed()}
      </p>
    {:else if phase === "failed"}
      <p class="p-3 text-[13px] leading-5 text-muted-foreground" role="status">
        <button
          type="button"
          class="rounded-sm text-left underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={onretry}
          data-person-card-retry=""
        >
          {m.people_card_load_failed()}
        </button>
      </p>
    {:else if phase === "missing"}
      <p class="p-3 text-[13px] leading-5 text-muted-foreground" role="status">
        {m.people_card_missing()}
      </p>
    {:else}
      <div class="flex items-center gap-3 p-3" aria-busy="true" data-person-card-skeleton="">
        <span class="sr-only">{m.common_status_loading()}</span>
        <Skeleton class="size-10 shrink-0 rounded-full" aria-hidden="true" />
        <div class="min-w-0 flex-1" aria-hidden="true">
          <div class="flex h-7 items-center"><Skeleton class="h-3.5 w-32" /></div>
          <div class="flex h-4 items-center"><Skeleton class="h-3 w-24" /></div>
        </div>
      </div>
    {/if}
  </div>
</div>
