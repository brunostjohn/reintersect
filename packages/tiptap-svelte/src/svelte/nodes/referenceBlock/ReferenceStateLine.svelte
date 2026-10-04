<script lang="ts">
  import type { StateLine, StateLineTone } from "@reintersect/effect/referenceLines";
  import { m } from "@reintersect/copy/messages";
  import { durationLabel } from "@reintersect/effect/referenceLines";
  import { syncShimmerPhase } from "@reintersect/ui/attachments";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    line: StateLine;
    now: number;
  }

  const { line, now }: Props = $props();

  const TONE_DOT_CLASSES: Record<StateLineTone, string> = {
    neutral: "bg-muted-foreground",
    progress: "bg-yellow-700 dark:bg-[#d29922]",
    success: "bg-green-700 dark:bg-[#3fb950]",
    failure: "bg-red-700 dark:bg-[#f85149]",
    warning: "bg-yellow-700 dark:bg-[#d29922]",
  };

  const elapsedLabel = (ms: number) =>
    ms < 60_000
      ? m.editor_references_elapsed_seconds({ seconds: Math.max(0, Math.floor(ms / 1000)) })
      : durationLabel(ms);

  const elapsed = $derived(
    line.live && line.since ? elapsedLabel(now - line.since.getTime()) : undefined,
  );
</script>

<p
  class="flex min-w-0 items-center gap-2 text-[13px] leading-[1.4] text-foreground/85"
  data-tone={line.tone}
  data-live={line.live}
>
  <span
    class={cn(
      "size-1.5 shrink-0 rounded-full",
      line.live ? "bg-brand-600 dark:bg-brand-300" : TONE_DOT_CLASSES[line.tone],
    )}
    aria-hidden="true"
  ></span>
  <span class="min-w-0 truncate">
    <span class={cn(line.live && "shimmer")} {@attach line.live ? syncShimmerPhase : undefined}
      >{line.text}</span
    >
    {#if elapsed}
      <span class="tabular-nums text-muted-foreground">{` · ${elapsed}`}</span>
    {/if}
  </span>
</p>
