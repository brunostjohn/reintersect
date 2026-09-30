<script lang="ts">
  import type { RsvpChoice } from "$lib/rsvp";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { RSVP_CHOICES } from "$lib/rsvp";

  const LABELS = {
    going: m.calls_recap_rsvp_going(),
    maybe: m.calls_recap_rsvp_maybe(),
    declined: m.calls_recap_rsvp_declined(),
  } satisfies Record<RsvpChoice, string>;

  const CHOSEN_TONES = {
    going:
      "border-transparent bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    maybe:
      "border-transparent bg-amber-400/20 text-amber-800 dark:bg-amber-300/15 dark:text-amber-200",
    declined: "border-transparent bg-red-500/15 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  } satisfies Record<RsvpChoice, string>;

  interface Props {
    answer: RsvpChoice | null;
    pending: RsvpChoice | null;
  }

  const { answer, pending }: Props = $props();
</script>

<fieldset class="flex flex-col">
  <legend class="text-sm font-medium text-foreground">{m.calls_rsvp_question()}</legend>
  <div class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
    {#each RSVP_CHOICES as choice (choice)}
      <button
        type="submit"
        name="response"
        value={choice}
        aria-pressed={answer === choice}
        aria-busy={pending === choice}
        aria-disabled={pending !== null}
        class={[
          "flex h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:cursor-default",
          answer === choice
            ? CHOSEN_TONES[choice]
            : "border-border bg-background text-foreground hover:bg-muted/50",
          pending !== null && pending !== choice && "opacity-60",
        ]}
        onclick={(event) => {
          if (pending !== null) event.preventDefault();
        }}
      >
        {#if pending === choice}
          <span class="text-muted-foreground">{m.calls_rsvp_saving()}</span>
        {:else}
          {#if answer === choice}
            <Check class="size-4 shrink-0" aria-hidden="true" />
          {/if}
          <span>{LABELS[choice]}</span>
        {/if}
      </button>
    {/each}
  </div>
</fieldset>
