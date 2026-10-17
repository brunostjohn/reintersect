<script lang="ts">
  import type { TaskOutcome } from "$lib/components/agents/messages/executeParts";
  import type { RunPhase } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import AgentRunStatusIcon from "./AgentRunStatusIcon.svelte";
  import PopInLine from "./PopInLine.svelte";

  interface Props {
    phase: RunPhase;
    label: string;
    labelKey: string;
    elapsed?: string;
    outcome?: TaskOutcome;
    surface?: "post" | "reply";
    class?: string;
  }

  const {
    phase,
    label,
    labelKey,
    elapsed,
    outcome,
    surface = "post",
    class: className,
  }: Props = $props();

  const active = $derived(phase === "queued" || phase === "running");
  const alerting = $derived(phase === "failed" || outcome?.kind === "failed");

  const POST_SURFACE = [
    "bg-muted/50 backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-50",
    "[@media(hover:hover){[data-run-row]:hover:not(:has([data-run-menu]:hover))_&}]:bg-muted/70",
  ];

  const REPLY_SURFACE = [
    "bg-muted/75 backdrop-blur-lg backdrop-saturate-150 dark:bg-muted-foreground/[0.08]",
    "[@media(hover:hover){[data-run-row]:hover:not(:has([data-run-menu]:hover))_&}]:bg-muted-foreground/10",
    "dark:[@media(hover:hover){[data-run-row]:hover:not(:has([data-run-menu]:hover))_&}]:bg-muted-foreground/[0.16]",
  ];

  const surfaceClass = $derived(surface === "reply" ? REPLY_SURFACE : POST_SURFACE);
</script>

<div
  role={alerting ? "alert" : "status"}
  aria-live="polite"
  aria-atomic="true"
  class={cn(
    "flex min-h-6 min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5",
    "text-[13px] leading-5 transition-colors",
    surfaceClass,
    active ? "text-muted-foreground" : "text-foreground",
    className,
  )}
>
  <PopInLine text={label} changeKey={labelKey} shimmer={active} class="flex-1" />

  {#if elapsed !== undefined}
    <span class="shrink-0 tabular-nums text-muted-foreground">{elapsed}</span>
  {/if}

  <AgentRunStatusIcon {phase} {outcome} />
</div>
