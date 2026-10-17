<script lang="ts">
  import type { LabStack } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import { cn } from "@reintersect/ui/utils";
  import LabFace from "./LabFace.svelte";
  import { REASON_GLYPHS } from "./reasons";

  interface Props {
    stack: LabStack;
    snoozed?: boolean;
    class?: string;
  }

  const { stack, snoozed = false, class: className }: Props = $props();

  const reasonPerson = $derived("person" in stack.reason ? stack.reason.person : null);
  const glyph = $derived(REASON_GLYPHS[stack.reason.kind]);
  const showsGlyph = $derived(
    stack.subject.kind === "conversation" || stack.subject.kind === "agentChat",
  );
</script>

{#if snoozed}
  <AlarmClock class={cn("size-3.5 text-muted-foreground", className)} aria-hidden="true" />
{:else if reasonPerson}
  <LabFace person={reasonPerson} class={className} />
{:else if showsGlyph}
  <glyph.icon class={cn("size-3.5", glyph.tone, className)} aria-hidden="true" />
{/if}
