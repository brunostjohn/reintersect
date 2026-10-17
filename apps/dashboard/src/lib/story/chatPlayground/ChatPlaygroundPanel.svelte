<script lang="ts">
  import type { ChatStructure } from "$lib/components/circleChat/chat/chatStructure";
  import type { PlaybackSpeed } from "./clock.svelte";
  import type { ChatPlaygroundWorld } from "./world.svelte";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Pause from "@lucide/svelte/icons/pause";
  import Play from "@lucide/svelte/icons/play";
  import { CORPUS } from "@reintersect/chat-structuring";
  import { cn } from "@reintersect/ui/utils";
  import { formatPlaybackOffset } from "./playbackTime";

  interface Props {
    world: ChatPlaygroundWorld;
    structure?: ChatStructure;
  }

  let { world, structure = $bindable("inline") }: Props = $props();

  const SPEEDS: ReadonlyArray<{ readonly value: PlaybackSpeed; readonly label: string }> = [
    { value: "1x", label: "1×" },
    { value: "4x", label: "4×" },
    { value: "16x", label: "16×" },
    { value: "instant", label: "Instant" },
  ];

  const STRUCTURES: ReadonlyArray<{ readonly value: ChatStructure; readonly label: string }> = [
    { value: "inline", label: "Inline" },
    { value: "labels", label: "Labels" },
    { value: "quiet", label: "Quiet" },
    { value: "rail", label: "Rail" },
  ];

  let open = $state(true);
  let speed = $state<PlaybackSpeed>("4x");

  const clock = $derived(world.clock);
  const elapsed = $derived(formatPlaybackOffset(clock.atMs));
  const total = $derived(formatPlaybackOffset(clock.durationMs));
  const f1 = $derived(Number.isFinite(world.f1) ? world.f1.toFixed(1) : "–");

  const togglePlay = () => (clock.playing ? clock.pause() : clock.play(speed));

  const chooseSpeed = (next: PlaybackSpeed) => {
    speed = next;
    if (clock.playing) clock.play(next);
  };

  const segmentClass = (active: boolean) =>
    cn(
      "h-7 flex-1 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:text-foreground",
    );
</script>

<aside
  class="fixed right-4 bottom-4 z-[60] w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border/70 bg-background text-[13px] text-foreground shadow-sm"
  aria-label="Playground controls"
>
  <button
    type="button"
    class="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    <span class="flex min-w-0 flex-col">
      <span class="text-[11px] font-medium text-muted-foreground">Circle live</span>
      <span class="truncate font-medium">{world.script.title}</span>
    </span>
    <span class="flex items-center gap-2">
      <span
        class="rounded-full border border-border/70 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
        title="Exact-match F1 of the fake structurer against gold, for messages shown so far"
      >
        F1 {f1}
      </span>
      <ChevronDown
        class={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "rotate-180")}
        aria-hidden="true"
      />
    </span>
  </button>

  {#if open}
    <div class="flex flex-col gap-3 border-t border-border/70 px-3.5 py-3">
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={clock.playing ? "Pause" : "Play"}
          onclick={togglePlay}
        >
          {#if clock.playing}
            <Pause class="size-3.5" aria-hidden="true" />
          {:else}
            <Play class="size-3.5" aria-hidden="true" />
          {/if}
        </button>
        <input
          type="range"
          class="min-w-0 flex-1 accent-foreground"
          min="0"
          max={clock.durationMs}
          step="100"
          value={clock.atMs}
          aria-label="Clock"
          oninput={(event) => clock.seek(Number(event.currentTarget.value))}
        >
        <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
          >{elapsed}
          / {total}</span
        >
      </div>

      <div class="flex gap-1 rounded-lg bg-muted/60 p-0.5">
        {#each SPEEDS as option (option.value)}
          <button
            type="button"
            class={segmentClass(speed === option.value)}
            aria-pressed={speed === option.value}
            onclick={() => chooseSpeed(option.value)}
          >
            {option.label}
          </button>
        {/each}
      </div>

      <fieldset class="min-w-0 border-0 p-0">
        <legend class="pb-1.5 text-xs font-medium text-muted-foreground">Structure</legend>
        <div class="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {#each STRUCTURES as option (option.value)}
            <button
              type="button"
              class={segmentClass(structure === option.value)}
              aria-pressed={structure === option.value}
              onclick={() => (structure = option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>
      </fieldset>

      <label class="flex flex-col gap-1.5">
        <span class="text-xs font-medium text-muted-foreground">Corpus</span>
        <select
          class="h-8 rounded-md border border-border bg-background px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={world.script.id}
          onchange={(event) => world.selectScript(event.currentTarget.value)}
        >
          {#each CORPUS as script (script.id)}
            <option value={script.id}>{script.title}</option>
          {/each}
        </select>
      </label>

      <label class="flex items-center justify-between gap-3">
        <span class="text-xs font-medium text-muted-foreground">Structurer mistakes</span>
        <input
          type="checkbox"
          class="size-4 accent-foreground"
          checked={world.mistakes}
          onchange={(event) => world.setMistakes(event.currentTarget.checked)}
        >
      </label>

      <label class="flex items-center justify-between gap-3">
        <span class="text-xs font-medium text-muted-foreground">Gold overlay</span>
        <input
          type="checkbox"
          class="size-4 accent-foreground"
          checked={world.gold}
          onchange={(event) => world.setGold(event.currentTarget.checked)}
        >
      </label>
    </div>
  {/if}
</aside>
