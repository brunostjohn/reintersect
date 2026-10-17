<script lang="ts">
  import type { LabStack } from "$lib/components/notificationsLab/types";
  import { cn } from "@reintersect/ui/utils";
  import LabFace from "$lib/components/notificationsLab/LabFace.svelte";
  import { settle } from "$lib/components/notificationsLab/labMotion";
  import { REASON_GLYPHS, reasonText } from "$lib/components/notificationsLab/reasons";

  interface Props {
    stack: LabStack;
    column?: boolean;
    class?: string;
  }

  const { stack, column = false, class: className }: Props = $props();

  const person = $derived(
    "person" in stack.reason && stack.subject.kind !== "dm" ? stack.reason.person : null,
  );
  const WIDE = "hidden [@container_activity_(min-width:48rem)]:inline";
  const NARROW_HIDDEN = "[@container_activity_(max-width:47.99rem)]:hidden";

  const glyph = $derived(REASON_GLYPHS[stack.reason.kind]);
  const approval = $derived(
    stack.subject.kind === "agentChat" && stack.subject.run === "needsApproval"
      ? stack.events.findLast((event) => event.kind === "approval")
      : undefined,
  );
</script>

{#key stack.reason.kind}
  <p
    class={cn(
      "flex h-6 min-w-0 items-center text-[13px] leading-5",
      column ? "gap-2" : "gap-1.5",
      className,
    )}
    data-activity-reason=""
    in:settle
  >
    <span class={cn("flex shrink-0 items-center justify-center", column ? "w-6" : NARROW_HIDDEN)}>
      {#if person}
        <LabFace {person} class={cn("size-4", column && NARROW_HIDDEN)} />
      {:else}
        <glyph.icon
          class={cn("size-3.5", glyph.tone, column && NARROW_HIDDEN)}
          aria-hidden="true"
        />
      {/if}
    </span>
    <span class={cn("truncate text-foreground/85", approval ? "shrink-0 max-w-full" : "min-w-0")}>
      {reasonText(stack.reason)}
    </span>
    {#if approval}
      <code
        class="hidden min-w-0 flex-1 truncate rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-xs text-foreground [@container_activity_(min-width:48rem)]:block"
        >{approval.detail}</code
      >
    {:else if stack.circle}
      <span class={cn(WIDE, "shrink-0 text-muted-foreground")} aria-hidden="true">·</span>
      <span class={cn(WIDE, "shrink-0 truncate text-muted-foreground")}>
        {stack.circle.emoji}
        {stack.circle.name}
      </span>
    {/if}
  </p>
{/key}
