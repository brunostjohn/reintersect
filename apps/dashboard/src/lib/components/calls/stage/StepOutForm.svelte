<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { formatAwayClock, parseStepOutTime, STEP_OUT_DEFAULT_MINUTES } from "./stepOutTime";

  interface Props {
    now?: () => number;
    initialText?: string;
    onStepOut: (untilMs: number) => void;
    class?: string;
  }

  const { now = Date.now, initialText = "", onStepOut, class: className }: Props = $props();

  const statusId = $props.id();

  let text = $state(untrack(() => initialText));
  let nowMs = $state(untrack(() => now()));

  const parsed = $derived(parseStepOutTime(text, nowMs));

  const CHIP =
    "flex min-h-8 flex-col items-center justify-center rounded-lg border border-card-foreground/10 px-2 py-1 text-xs font-medium tabular-nums text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none max-md:min-h-12 max-md:text-base";

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (parsed.status === "ready") onStepOut(parsed.untilMs);
  };

  const stepOutIn = (minutes: number) => onStepOut(now() + minutes * 60_000);
</script>

<form class={cn("flex flex-col gap-2", className)} onsubmit={submit}>
  <p class="px-1 text-xs font-medium text-muted-foreground max-md:text-sm">
    {m.calls_away_picker_title()}
  </p>

  <div class="grid grid-cols-3 gap-1 max-md:gap-2">
    {#each STEP_OUT_DEFAULT_MINUTES as minutes (minutes)}
      {@const time = formatAwayClock(nowMs + minutes * 60_000)}
      <button
        type="button"
        class={CHIP}
        aria-label={m.calls_away_default_label({ minutes, time })}
        onclick={() => stepOutIn(minutes)}
      >
        {m.calls_away_minutes({ minutes })}
      </button>
    {/each}
  </div>

  <input
    type="text"
    bind:value={text}
    oninput={() => (nowMs = now())}
    aria-label={m.calls_away_input_label()}
    aria-describedby={statusId}
    aria-invalid={parsed.status === "past" || parsed.status === "tooFar" || undefined}
    placeholder={m.calls_away_input_placeholder()}
    autocomplete="off"
    class="h-8 w-full rounded-lg border border-card-foreground/10 bg-transparent px-2 text-xs text-primary outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive/60 max-md:h-11 max-md:text-base"
  >

  <div
    id={statusId}
    aria-live="polite"
    class={parsed.status === "empty"
      ? "sr-only"
      : "flex min-h-8 items-center justify-between gap-2 px-1 text-xs max-md:min-h-11 max-md:text-sm"}
  >
    {#if parsed.status === "ready"}
      <span class="font-medium tabular-nums text-primary">
        {m.calls_away_until({ time: formatAwayClock(parsed.untilMs) })}
      </span>
      <Button
        type="submit"
        size="sm"
        class="h-7 rounded-lg px-3 text-xs max-md:h-10 max-md:text-sm"
      >
        {m.calls_away_step_out()}
      </Button>
    {:else if parsed.status === "tooFar"}
      <span class="text-destructive dark:text-red-400">{m.calls_away_refused_too_far()}</span>
    {:else if parsed.status === "past"}
      <span class="text-destructive dark:text-red-400">{m.calls_away_refused_past()}</span>
    {:else if parsed.status === "unparsed"}
      <span class="text-muted-foreground">{m.calls_away_unparsed()}</span>
    {/if}
  </div>
</form>
