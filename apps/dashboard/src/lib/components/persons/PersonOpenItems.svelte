<script module lang="ts">
  const OPEN_ITEMS_PREVIEW = 4;
</script>

<script lang="ts">
  import type { PersonPromiseView, PersonWaitView } from "./types";
  import Hourglass from "@lucide/svelte/icons/hourglass";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import { useZeroMutation } from "$lib/components/zero";
  import ExternalPromiseRow from "./ExternalPromiseRow.svelte";
  import {
    PERSON_CARD_GHOST_CLASS,
    PERSON_CARD_HEADING_CLASS,
    PERSON_CARD_SECTION_CLASS,
  } from "./personCardStyles";

  interface Props {
    waits: ReadonlyArray<PersonWaitView>;
    promises: ReadonlyArray<PersonPromiseView>;
    now: number;
    peek?: boolean;
  }

  const { waits, promises, now, peek = false }: Props = $props();

  const headingId = $props.id();
  const listId = `${headingId}-list`;

  const resolve = useZeroMutation(() => ({
    mutator: mutators.conversation.resolveExternalWait,
    errorMessage: m.people_wait_failed(),
  }));

  let expanded = $state(false);

  const count = $derived(waits.length + promises.length);
  const shownWaits = $derived(expanded ? waits : Array.take(waits, OPEN_ITEMS_PREVIEW));
  const shownPromises = $derived(
    expanded ? promises : Array.take(promises, OPEN_ITEMS_PREVIEW - shownWaits.length),
  );
  const hidden = $derived(count - shownWaits.length - shownPromises.length);

  const waitingLine = ({ conversationTitle, probable }: PersonWaitView) => {
    if (conversationTitle === null) {
      return probable ? m.people_card_waiting_probably() : m.people_card_waiting();
    }

    return probable
      ? m.people_card_waiting_in_probably({ title: conversationTitle })
      : m.people_card_waiting_in({ title: conversationTitle });
  };
</script>

<section class={PERSON_CARD_SECTION_CLASS} aria-labelledby={headingId} data-person-card-open="">
  <h3 id={headingId} class={PERSON_CARD_HEADING_CLASS}>
    {m.people_card_open()}
    <span class="font-normal tabular-nums">{count}</span>
  </h3>

  <ul id={listId} class="flex flex-col gap-1.5">
    {#each shownWaits as wait (wait.id)}
      <li class="flex min-w-0 items-start gap-2" data-person-card-wait={wait.id}>
        <span class="flex h-5 w-4 shrink-0 items-center justify-center">
          <Hourglass class={cn("size-3.5", PHASE_TONES.waiting)} aria-hidden="true" />
        </span>
        <div class="flex min-w-0 flex-1 flex-col">
          <MachineText
            wrap
            class={cn(
              "line-clamp-2 text-[13px] leading-5 [overflow-wrap:anywhere]",
              MACHINE_TITLE_TONE,
            )}
          >
            {wait.why}
          </MachineText>
          <div class="flex min-h-7 min-w-0 flex-wrap items-center gap-x-1">
            <p
              class="min-w-0 flex-[1_1_auto] py-1.5 text-xs leading-4 text-muted-foreground [overflow-wrap:anywhere] [text-wrap:pretty]"
              data-person-card-wait-probable={wait.probable ? "" : undefined}
            >
              {waitingLine(wait)}
            </p>
            {#if !peek}
              <div class="ml-auto flex shrink-0 items-center">
                <button
                  type="button"
                  class={cn(PERSON_CARD_GHOST_CLASS, "text-foreground")}
                  onclick={() => void resolve.mutate({ id: wait.id, resolution: "manual" })}
                  data-person-card-answered=""
                >
                  {m.people_card_they_answered()}
                </button>
                <button
                  type="button"
                  class={cn(PERSON_CARD_GHOST_CLASS, "-ml-1 text-muted-foreground")}
                  onclick={() => void resolve.mutate({ id: wait.id, resolution: "dismissed" })}
                >
                  {m.people_card_dismiss()}
                </button>
              </div>
            {/if}
          </div>
        </div>
      </li>
    {/each}

    {#each shownPromises as promise (promise.id)}
      <li><ExternalPromiseRow {promise} {now} {peek} /></li>
    {/each}
  </ul>

  {#if hidden > 0 || expanded}
    <button
      type="button"
      class={cn(PERSON_CARD_GHOST_CLASS, "-ml-2 w-fit text-muted-foreground")}
      aria-expanded={expanded}
      aria-controls={listId}
      onclick={() => (expanded = !expanded)}
    >
      {expanded ? m.people_card_show_less() : m.people_card_show_more({ count: hidden })}
    </button>
  {/if}
</section>
