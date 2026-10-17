<script lang="ts">
  import type { CallRsvpResponse } from "$lib/components/calls/callRecord";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { CALL_RSVP_LABELS } from "./callPeople";

  const RESPONSES: readonly CallRsvpResponse[] = ["going", "maybe", "declined"];

  const CHOSEN_TONES = {
    going: "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    maybe: "bg-amber-400/20 text-amber-800 dark:bg-amber-300/15 dark:text-amber-200",
    declined: "bg-red-500/15 text-red-700 dark:bg-red-400/15 dark:text-red-300",
  } satisfies Record<CallRsvpResponse, string>;

  interface Props {
    value: CallRsvpResponse | null;
    onChange: (response: CallRsvpResponse) => void;
    disabled?: boolean;
    class?: string;
  }

  const { value, onChange, disabled = false, class: className }: Props = $props();
</script>

<fieldset
  class={cn("inline-flex shrink-0 items-center rounded-md border border-border/70 p-0.5", className)}
>
  <legend class="sr-only">{m.calls_recap_rsvp_your_answer()}</legend>
  {#each RESPONSES as response (response)}
    <button
      type="button"
      aria-pressed={value === response}
      {disabled}
      class={cn(
        "h-6 cursor-pointer rounded-[4px] px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60 max-md:h-8 max-md:px-3",
        value === response
          ? ["font-medium", CHOSEN_TONES[response]]
          : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
      )}
      onclick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (value !== response) onChange(response);
      }}
    >
      {CALL_RSVP_LABELS[response]}
    </button>
  {/each}
</fieldset>
