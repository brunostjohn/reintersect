<script lang="ts">
  import type { LabSubject } from "./types";
  import Blocks from "@lucide/svelte/icons/blocks";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import Gavel from "@lucide/svelte/icons/gavel";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import Phone from "@lucide/svelte/icons/phone";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { cn } from "@reintersect/ui/utils";
  import { agentGlyph } from "$lib/components/activity/agentGlyph";
  import { PhaseGlyph } from "$lib/components/circleChat/primitives";

  interface Props {
    subject: LabSubject;
    class?: string;
  }

  const { subject, class: className }: Props = $props();

  const GLYPH = "size-3.5 shrink-0";
  const WAITING = "text-amber-600 dark:text-amber-400";
</script>

{#if subject.kind === "conversation"}
  <PhaseGlyph phase={subject.phase} class={className} />
{:else if subject.kind === "agentChat"}
  {@const AgentIcon = agentGlyph(subject.agent)}
  <AgentIcon
    class={cn(GLYPH, "text-foreground/80", className)}
    aria-hidden="true"
    data-agent-glyph={subject.agent}
  />
{:else if subject.kind === "dm"}
  <MessageSquare class={cn(GLYPH, "text-muted-foreground", className)} aria-hidden="true" />
{:else if subject.kind === "call"}
  <span class={cn("relative flex", className)}>
    <Phone class={cn(GLYPH, "text-foreground/80")} aria-hidden="true" />
    {#if subject.live}
      <span
        class="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-brand-600 dark:bg-brand-300"
        aria-hidden="true"
      ></span>
    {/if}
  </span>
{:else if subject.kind === "decision"}
  <Gavel
    class={cn(GLYPH, "text-emerald-600 dark:text-emerald-400", className)}
    aria-hidden="true"
  />
{:else if subject.kind === "app"}
  <Blocks class={cn(GLYPH, "text-muted-foreground", className)} aria-hidden="true" />
{:else if subject.kind === "integration"}
  <Unplug class={cn(GLYPH, WAITING, className)} aria-hidden="true" />
{:else}
  <CalendarClock
    class={cn(GLYPH, subject.overdue ? WAITING : "text-muted-foreground", className)}
    aria-hidden="true"
  />
{/if}
