<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonPromiseView } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import { isPromisePastDue, promiseDueLabel } from "$lib/components/dms/promises/promises";
  import { useZeroMutation } from "$lib/components/zero";
  import { PERSON_CARD_GHOST_CLASS } from "./personCardStyles";

  interface Props {
    promise: PersonPromiseView;
    now: number;
    peek?: boolean;
    lead?: Snippet;
    owner?: Snippet;
    class?: string;
  }

  const { promise, now, peek = false, lead, owner, class: className }: Props = $props();

  const resolve = useZeroMutation(() => ({
    mutator: mutators.personPromise.resolve,
    errorMessage: m.people_promise_failed(),
  }));

  const pastDue = $derived(isPromisePastDue(promise.dueAt, now));
  const due = $derived(promiseDueLabel(promise.dueAt, now));
  const promised = $derived(
    promise.owedToName === null
      ? m.people_card_promised()
      : m.people_card_promised_to({ name: promise.owedToName }),
  );
</script>

<div
  class={cn("flex min-w-0 items-start gap-2", className)}
  data-external-promise={promise.id}
  data-promise-state={pastDue ? "overdue" : "open"}
>
  <span class="flex h-5 w-4 shrink-0 items-center justify-center">
    {#if lead}
      {@render lead()}
    {:else}
      <CalendarClock
        class={cn("size-3.5", pastDue ? PHASE_TONES.waiting : "text-muted-foreground")}
        aria-hidden="true"
      />
    {/if}
  </span>

  <div class="flex min-w-0 flex-1 flex-col">
    <MachineText
      wrap
      announce={false}
      class={cn("line-clamp-2 text-[13px] leading-5 [overflow-wrap:anywhere]", MACHINE_TITLE_TONE)}
    >
      <span class="sr-only">{m.people_promise_owner({ name: promise.ownerName })}:</span>
      {promise.text}
    </MachineText>

    <div class="flex min-h-7 min-w-0 flex-wrap items-center gap-x-1">
      <p
        class={cn(
          "min-w-0 flex-[1_1_auto] py-1.5 text-xs leading-4 [overflow-wrap:anywhere] [text-wrap:pretty]",
          pastDue ? "text-foreground/80" : "text-muted-foreground",
        )}
      >
        {#if owner}
          {@render owner()}
          {#if promise.probable}
            <span class="text-muted-foreground" data-external-promise-probable="">
              {m.people_probably_mark()}
            </span>
          {/if}
          <span aria-hidden="true">·</span>
        {:else if promise.probable}
          <span data-external-promise-probable="">
            {m.people_probably_name({ name: promise.ownerName })}
          </span>
          <span aria-hidden="true">·</span>
        {/if}
        <span>{due ?? promised}</span>
      </p>
      {#if !peek}
        <div class="ml-auto flex shrink-0 items-center">
          <button
            type="button"
            class={cn(PERSON_CARD_GHOST_CLASS, "text-foreground")}
            onclick={() => void resolve.mutate({ id: promise.id, resolution: "manual" })}
            data-external-promise-kept=""
          >
            {m.people_card_they_sent_it()}
          </button>
          <button
            type="button"
            class={cn(PERSON_CARD_GHOST_CLASS, "-ml-1 text-muted-foreground")}
            onclick={() => void resolve.mutate({ id: promise.id, resolution: "dismissed" })}
          >
            {m.people_card_dismiss()}
          </button>
        </div>
      {/if}
    </div>
  </div>
</div>
