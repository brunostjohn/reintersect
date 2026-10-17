<script lang="ts" module>
  export interface PlaythroughScreen {
    readonly value: string;
    readonly label: string;
  }

  export const PLAYTHROUGH_ACTION_CLASS =
    "inline-flex h-8 items-center justify-center rounded-md border border-border px-3 text-[13px] transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { FlowSpeed } from "$lib/story/fakeBackend";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    stage: string;
    screens: ReadonlyArray<PlaythroughScreen>;
    current: string;
    speed: FlowSpeed;
    onJump: (value: string) => void;
    onSpeed: (speed: FlowSpeed) => void;
    onReset: () => void;
    actions?: Snippet;
  }

  const { stage, screens, current, speed, onJump, onSpeed, onReset, actions }: Props = $props();

  const SPEEDS: ReadonlyArray<{ readonly value: FlowSpeed; readonly label: string }> = [
    { value: "realistic", label: "Realistic" }, // i18n-ignore: storybook playground
    { value: "instant", label: "Instant" }, // i18n-ignore: storybook playground
  ];

  let open = $state(true);

  const segmentClass = (active: boolean) =>
    cn(
      "h-7 flex-1 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:text-foreground",
    );
</script>

<!-- i18n-ignore: storybook playground -->
<aside
  class="fixed right-4 bottom-4 z-[60] w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border/70 bg-background text-[13px] text-foreground shadow-sm"
  aria-label="Playthrough controls"
>
  <button
    type="button"
    class="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    <span class="flex min-w-0 flex-col">
      <!-- i18n-ignore: storybook playground -->
      <span class="text-[11px] font-medium text-muted-foreground uppercase tracking-wide"
        >Playthrough</span
      >
      <span class="truncate font-medium">{stage}</span>
    </span>
    <ChevronDown
      class={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "rotate-180")}
      aria-hidden="true"
    />
  </button>

  {#if open}
    <div class="flex flex-col gap-3 border-t border-border/70 px-3.5 py-3">
      <label class="flex flex-col gap-1.5">
        <!-- i18n-ignore: storybook playground -->
        <span class="text-xs font-medium text-muted-foreground">Jump to</span>
        <select
          class="h-8 rounded-md border border-border bg-background px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={current}
          onchange={(event) => onJump(event.currentTarget.value)}
        >
          {#each screens as screen (screen.value)}
            <option value={screen.value}>{screen.label}</option>
          {/each}
        </select>
      </label>

      <div class="flex flex-col gap-1.5">
        <!-- i18n-ignore: storybook playground -->
        <span class="text-xs font-medium text-muted-foreground">Speed</span>
        <div class="flex gap-1 rounded-lg bg-muted/60 p-0.5">
          {#each SPEEDS as option (option.value)}
            <button
              type="button"
              class={segmentClass(speed === option.value)}
              aria-pressed={speed === option.value}
              onclick={() => onSpeed(option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>
      </div>

      {#if actions}
        <div class="flex flex-col gap-1.5">{@render actions()}</div>
      {/if}

      <button
        type="button"
        class="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onReset}
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <!-- i18n-ignore: storybook playground -->
        Start over
      </button>
    </div>
  {/if}
</aside>
